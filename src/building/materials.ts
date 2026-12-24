/**
 * How surfaces look. The light was calculated once in Blender (Cycles) and stored:
 *   - walls, floors and simple shapes carry two light maps, one for daylight and one for the lamps;
 *   - furniture carries the same light at its vertices;
 *   - moving parts read the light in the middle of their room from six directions (an "ambient cube");
 *   - every room has a small panorama of itself, which its shiny surfaces reflect.
 * Direct sunlight and its shadows are live, so the sun can move and robots cast real shadows.
 *
 * Rooms are drawn one by one in their own metres: x right, y up, z towards the viewer, with the
 * window in the plane z = 0. The camera never turns, so view space and room space share their axes.
 */
import {
  Color,
  CustomToneMapping,
  FrontSide,
  Matrix4,
  MeshDepthMaterial,
  ShaderChunk,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  Vector4,
  type DataArrayTexture,
  type IUniform,
  type Texture,
} from 'three';

/** AgX with a little more contrast and colour than the neutral look. */
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment
  .replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
    vec3 c = sRGBTransferEOTFInverse( AgXToneMapping( color ) );
    c = mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, 1.24 );
    c = clamp( ( c - 0.5 ) * 1.14 + 0.5, 0.0, 1.0 );
    return c * ( c * ( c * 0.305306011 + 0.682171111 ) + 0.012522878 );
  }
`,
  )
  .replace(
    'vec3 AgXToneMapping( vec3 color ) {',
    `vec3 sRGBTransferEOTFInverse( vec3 c ) {
    return mix( 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, 12.92 * c, vec3( lessThan( c, vec3( 0.0031308 ) ) ) );
  }
  vec3 AgXToneMapping( vec3 color ) {`,
  );
export const toneMapping = CustomToneMapping;

/** Colour, and relief with roughness, one layer per material. */
interface Layers {
  paint: DataArrayTexture;
  relief: DataArrayTexture;
  /** Brightness of every layer of `paint`. */
  scales: number[];
}

/** Pictures shared by all rooms. */
export interface SurfaceMaps extends Layers {
  /** The figure's own: skin, shirt, trousers and shoes, hair. */
  figure: Layers;
  day: Texture;
  lamp: Texture;
  envDay: Texture;
  envLamp: Texture;
  range: { day: number; lamp: number; env: number };
}

/** Light arriving from +x, −x, +y, −y, +z, −z. */
export type Probe = [number, number, number][];
const toVectors = (probe: Probe) => probe.map((c) => new Vector3(...c));

/** What all materials of one room share; the numbers move when the light changes. */
export interface RoomUniforms {
  /** Colour and strength of the stored daylight, of the lamps and of glowing surfaces. */
  uDay: IUniform<Color>;
  uLamp: IUniform<number>;
  uGlow: IUniform<number>;
  /** Opening through which the sun shines: x0, y0, x1, y1. */
  uWindow: IUniform<Vector4>;
  /** Things that move, as balls: middle and radius. */
  uBalls: IUniform<Vector4[]>;
}

export interface RoomLook {
  w: number;
  h: number;
  /** Place of the room in the light-map and panorama atlas. */
  cell: number;
  probe: { day: Probe; lamp: Probe };
  lampTint: [number, number, number];
  /** Stands outside: no walls to shade or reflect. */
  outside?: boolean;
  /**
   * Room for the balls that stand for the things that move, to darken the floor and the walls near them.
   * The same number in every room, so that all rooms share one program; balls without a radius do nothing.
   */
  balls: number;
}

export const LEVELS = 4;

/**
 * Soft edges for shadows: a tent over 5 × 5 texels in nine fetches (Ignacio Castaño, "Shadow Mapping
 * Summary"). The filter of three.js scatters its samples with a noise that is tied to the screen, so every
 * edge glittered while the page scrolled.
 */
const SOFTEN = /* glsl */ `
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    float soften( sampler2DShadow map, vec2 size, float bias, vec4 coord ) {
      vec3 p = coord.xyz / coord.w + vec3( 0.0, 0.0, bias );
      if ( p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0 ) return 1.0;
      vec2 texel = 1.0 / size;
      vec2 uv = p.xy * size + 0.5;
      vec2 base = floor( uv );
      vec2 f = uv - base;
      base = ( base - 0.5 ) * texel;
      vec2 w0 = 4.0 - 3.0 * f, w1 = vec2( 7.0 ), w2 = 1.0 + 3.0 * f;
      vec2 a = ( ( 3.0 - 2.0 * f ) / w0 - 2.0 ) * texel + base;
      vec2 b = ( 3.0 + f ) / w1 * texel + base;
      vec2 c = ( f / w2 + 2.0 ) * texel + base;
      float sum = w0.x * w0.y * texture( map, vec3( a.x, a.y, p.z ) );
      sum += w1.x * w0.y * texture( map, vec3( b.x, a.y, p.z ) );
      sum += w2.x * w0.y * texture( map, vec3( c.x, a.y, p.z ) );
      sum += w0.x * w1.y * texture( map, vec3( a.x, b.y, p.z ) );
      sum += w1.x * w1.y * texture( map, vec3( b.x, b.y, p.z ) );
      sum += w2.x * w1.y * texture( map, vec3( c.x, b.y, p.z ) );
      sum += w0.x * w2.y * texture( map, vec3( a.x, c.y, p.z ) );
      sum += w1.x * w2.y * texture( map, vec3( b.x, c.y, p.z ) );
      sum += w2.x * w2.y * texture( map, vec3( c.x, c.y, p.z ) );
      return sum / 144.0;
    }
  #endif
`;

const VERTEX = /* glsl */ `
  attribute vec2 light;
  attribute vec4 paint;
  attribute vec4 surface;
  varying vec3 vPlace;
  varying vec3 vTurn;
  varying vec2 vTexture;
  varying vec2 vLight;
  varying vec4 vPaint;
  flat varying vec4 vSurface;
  #include <common>
  #include <shadowmap_pars_vertex>
  #include <skinning_pars_vertex>
  void main() {
    #include <skinbase_vertex>
    #include <beginnormal_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vec4 worldPosition = modelMatrix * vec4( transformed, 1.0 );
    #include <shadowmap_vertex>
    vPlace = worldPosition.xyz;
    vTurn = transformedNormal;
    vTexture = uv;
    vLight = light;
    vPaint = paint * paint;
    vSurface = surface;
  }`;

const FRAGMENT = /* glsl */ `
  precision highp sampler2DArray;
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  ${SOFTEN}
  varying vec3 vPlace;
  varying vec3 vTurn;
  varying vec2 vTexture;
  varying vec2 vLight;
  varying vec4 vPaint;
  flat varying vec4 vSurface;
  uniform sampler2DArray uPaint, uRelief;
  uniform sampler2D uDayMap, uLampMap, uEnvDay, uEnvLamp;
  uniform float uScale[ LAYERS ];
  uniform vec3 uRange, uDay, uLampTint, uBoxLow, uBoxHigh, uTint;
  uniform vec3 uProbeDay[ 6 ], uProbeLamp[ 6 ];
  uniform vec4 uWindow;
  uniform vec2 uCell;
  uniform float uLamp, uGlow, uOpacity, uTime;
  #if BALLS > 0
    uniform vec4 uBalls[ BALLS ];
    // the soft light that a thing nearby keeps away; the stored light knows only what never moves
    float unhidden( vec3 n ) {
      float left = 1.0;
      for ( int i = 0; i < BALLS; i ++ ) {
        if ( uBalls[ i ].w <= 0.0 ) continue;
        vec3 to = uBalls[ i ].xyz - vPlace;
        float far = max( dot( to, to ), 1e-4 );
        left *= 1.0 - 0.75 * max( dot( n, to ), 0.0 ) * inversesqrt( far ) * min( uBalls[ i ].w * uBalls[ i ].w / far, 1.0 );
      }
      return left;
    }
  #endif

  float bright( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }

  vec3 probe( vec3 p[ 6 ], vec3 n ) {
    vec3 w = n * n;
    return w.x * ( n.x > 0.0 ? p[ 0 ] : p[ 1 ] ) + w.y * ( n.y > 0.0 ? p[ 2 ] : p[ 3 ] ) + w.z * ( n.z > 0.0 ? p[ 4 ] : p[ 5 ] );
  }

  // the panorama, seen from where the surface is; blurred more for rougher surfaces
  vec3 reflected( vec3 ray, float rough ) {
    vec3 from = clamp( vPlace, uBoxLow + 0.01, uBoxHigh - 0.01 );
    vec3 reach = max( ( uBoxLow - from ) / ray, ( uBoxHigh - from ) / ray );
    vec3 hit = from + ray * min( min( reach.x, reach.y ), reach.z ) - vec3( 0.0, uBoxHigh.y * 0.5, -1.0 );
    vec2 at = vec2( atan( hit.x, -hit.z ) * 0.15915494 + 0.5, asin( clamp( hit.y / length( hit ), -1.0, 1.0 ) ) * 0.31830989 + 0.5 );
    at = ( uCell + clamp( at, vec2( 0.004, 0.008 ), vec2( 0.996, 0.992 ) ) ) * vec2( 0.25, 0.25 / float( LEVELS ) );
    float level = pow( rough, 0.7 ) * float( LEVELS - 1 );
    float low = floor( level );
    vec2 a = at + vec2( 0.0, low / float( LEVELS ) );
    vec2 b = at + vec2( 0.0, min( low + 1.0, float( LEVELS - 1 ) ) / float( LEVELS ) );
    vec3 day = mix( texture2D( uEnvDay, a ).rgb, texture2D( uEnvDay, b ).rgb, level - low );
    vec3 lamp = mix( texture2D( uEnvLamp, a ).rgb, texture2D( uEnvLamp, b ).rgb, level - low );
    return ( day * day * uDay + lamp * lamp * uLamp ) * uRange.z;
  }

  // how much of the sun passes the window: the edges get softer deeper in the room
  float through( vec3 sun, float plane ) {
    float far = ( plane - vPlace.z ) / max( sun.z, 0.05 );
    if ( far < 0.0 ) return 1.0;
    vec2 at = vPlace.xy + sun.xy * far;
    float soft = 0.004 + 0.012 * far;
    vec2 low = smoothstep( uWindow.xy - soft, uWindow.xy + soft, at );
    vec2 high = 1.0 - smoothstep( uWindow.zw - soft, uWindow.zw + soft, at );
    return low.x * low.y * high.x * high.y;
  }

  void main() {
    vec3 V = normalize( cameraPosition - vPlace );
    vec3 N = normalize( vTurn );
    vec3 color = vec3( 1.0 );
    float rough = clamp( vSurface.y * 0.00784314, 0.06, 1.0 );
    float metal = vSurface.z * 0.00392157;
    float flags = vSurface.w;
    #ifndef PLAIN
      float layer = vSurface.x;
      vec3 at = vec3( vTexture.x, 1.0 - vTexture.y, layer );
      vec3 relief = texture( uRelief, at ).rgb;
      color = texture( uPaint, at ).rgb * uScale[ int( layer + 0.5 ) ];
      if ( mod( floor( flags * 0.5 ), 2.0 ) > 0.5 ) {
        if ( relief.b < 0.45 ) discard;
        relief.b = 0.6;
      }
      rough = clamp( rough * relief.b, 0.06, 1.0 );
      vec2 bend = relief.rg * 2.0 - 1.0;
      vec3 px = dFdx( vPlace ), py = dFdy( vPlace );
      vec2 ux = dFdx( vTexture ), uy = dFdy( vTexture );
      float turn = ux.x * uy.y - ux.y * uy.x;
      vec3 T = ( px * uy.y - py * ux.y ) * sign( turn );
      vec3 B = ( py * ux.x - px * uy.x ) * sign( turn );
      float size = max( dot( T, T ), dot( B, B ) );
      vec3 face = N;
      #ifdef FIGURE
        // very small, as on the roof, folds and seams would only flicker
        bend *= 1.0 - smoothstep( 0.006, 0.014, max( length( ux ), length( uy ) ) );
        if ( size > 0.0 ) N = normalize( N + ( T * bend.x + B * bend.y ) * inversesqrt( size ) );
      #else
        if ( layer > 0.5 && size > 0.0 ) N = normalize( N + ( T * bend.x + B * bend.y ) * inversesqrt( size ) );
      #endif
    #endif

    // stored light
    vec3 day, lamp, glow = vec3( 0.0 );
    #ifdef MOVING
      color *= vPaint.rgb * uTint;
      day = probe( uProbeDay, N ) * 1.35;
      lamp = probe( uProbeLamp, N ) * 1.35;
      glow = vPaint.rgb * vPaint.a * 8.0;
      #if BALLS > 0
        float left = unhidden( N );
        day *= left;
        lamp *= left;
      #endif
      #ifdef WORN
        // robots and figures know which of their points lie hidden in joints and seams
        float seen = 1.0 - 0.85 * vLight.x;
        day *= seen;
        lamp *= seen;
      #endif
    #else
      if ( mod( flags, 2.0 ) > 0.5 ) {
        day = vPaint.rgb * uRange.x;
        lamp = vPaint.a * uRange.y * uLampTint;
        if ( flags > 3.5 ) glow = vec3( 2.6, 2.2, 1.7 );
      } else {
        color *= vPaint.rgb;
        glow = vPaint.rgb * vPaint.a * 8.0;
        vec3 d = texture2D( uDayMap, vLight ).rgb, l = texture2D( uLampMap, vLight ).rgb;
        day = d * d * uRange.x;
        lamp = l * l * uRange.y;
      }
      #ifndef PLAIN
        // small relief also catches the soft light, which comes from the window and the ceiling
        float lean = 1.0 + 0.9 * dot( N - face, vec3( 0.25, 0.75, 0.6 ) );
        day *= lean;
        lamp *= lean;
      #endif
      #if BALLS > 0
        float left = unhidden( N );
        day *= left;
        lamp *= left;
      #endif
    #endif
    vec3 soft = day * uDay + lamp * uLamp;

    vec3 body = color * ( 1.0 - metal );
    vec3 shine = mix( vec3( 0.04 ), color, metal );
    float NV = clamp( abs( dot( N, V ) ), 0.02, 1.0 );
    vec3 result = body * soft + glow * uGlow;
    float gloss = 1.0;
    #ifdef FIGURE
      // the light in its eyes is painted
      gloss -= smoothstep( 0.93, 0.98, rough );
    #endif

    // reflections, weaker where little light arrives
    vec4 r = rough * vec4( -1.0, -0.0275, -0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, -0.04 );
    vec2 ab = vec2( -1.04, 1.04 ) * ( min( r.x * r.x, exp2( -9.28 * NV ) ) * r.x + r.y ) + r.zw;
    vec3 middle = ( uProbeDay[ 2 ] + uProbeDay[ 4 ] ) * 0.5 * uDay + ( uProbeLamp[ 2 ] + uProbeLamp[ 4 ] ) * 0.5 * uLamp;
    float open = clamp( bright( soft ) / max( bright( middle ), 0.001 ) * 1.4, mix( 0.12, 0.8, metal ), 1.0 );
    #if defined( FIGURE ) && defined( OUTSIDE )
      // under the open sky black hair would turn grey
      open *= 0.3;
    #endif
    result += reflected( reflect( -V, N ), rough ) * ( shine * ab.x + ab.y ) * open * gloss;

    #if NUM_DIR_LIGHTS > 0
      vec3 sun = directionalLights[ 0 ].direction;
      float NL = dot( N, sun );
      if ( NL > 0.0 ) {
        float reach = NL;
        #ifndef OUTSIDE
          reach *= through( sun, 0.0 ) * through( sun, 0.04 );
        #endif
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow s = directionalLightShadows[ 0 ];
          if ( reach > 0.0 && receiveShadow ) reach *= soften( directionalShadowMap[ 0 ], s.shadowMapSize, s.shadowBias, vDirectionalShadowCoord[ 0 ] );
        #endif
        vec3 H = normalize( V + sun );
        float a = rough * rough, a2 = a * a, NH = max( dot( N, H ), 0.0 ), k = a * 0.5;
        float d = NH * NH * ( a2 - 1.0 ) + 1.0;
        float spec = a2 / ( PI * d * d ) * 0.25 / ( ( NV * ( 1.0 - k ) + k ) * ( NL * ( 1.0 - k ) + k ) );
        vec3 fresnel = shine + ( 1.0 - shine ) * pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 );
        result += directionalLights[ 0 ].color * reach * ( body * RECIPROCAL_PI + fresnel * min( spec, 12.0 ) * gloss );
      }
    #endif

    float alpha = 1.0;
    #ifdef GHOST
      // a projection: bright edges, thin lines running down
      float rim = pow( 1.0 - NV, 1.6 );
      float lines = 0.72 + 0.28 * sin( vPlace.y * 170.0 + uTime * 7.0 );
      result = uTint * ( 0.35 + 2.6 * rim ) * lines;
      alpha = uOpacity * ( 0.3 + 0.7 * rim ) * lines;
    #endif
    #ifdef GLASS
      alpha = 0.16 + 0.7 * pow( 1.0 - NV, 3.0 );
    #endif
    gl_FragColor = vec4( result, alpha );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // a trace of noise keeps soft gradients free of bands
    gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 160.0;
  }`;

/** 'ground': a moving part on which other things stand, so they darken it like the fixed parts. */
export type SurfaceKind = 'fixed' | 'moving' | 'ground' | 'robot' | 'figure' | 'ghost' | 'glass';

/** One material of a room. Fixed parts have stored light, everything else moves through the room. */
export function surface(
  kind: SurfaceKind,
  maps: SurfaceMaps,
  room: RoomLook,
  shared: RoomUniforms,
): ShaderMaterial {
  const { paint, relief, scales } = kind === 'figure' ? maps.figure : maps;
  const defines: Record<string, string | number> = {
    LAYERS: scales.length,
    LEVELS,
    BALLS: kind === 'fixed' || kind === 'ground' ? room.balls : 0,
  };
  if (kind !== 'fixed') defines['MOVING'] = '';
  if (kind === 'robot' || kind === 'ghost') defines['PLAIN'] = '';
  if (kind === 'robot' || kind === 'ghost' || kind === 'figure') defines['WORN'] = '';
  if (kind === 'figure') defines['FIGURE'] = '';
  if (kind === 'ghost') defines['GHOST'] = '';
  if (kind === 'glass') defines['GLASS'] = '';
  if (room.outside) defines['OUTSIDE'] = '';
  const far = room.outside ? 30 : 0;
  const material = new ShaderMaterial({
    name: `room-${kind}`,
    defines,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    lights: true,
    side: FrontSide,
    shadowSide: FrontSide,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      ...shared,
      uPaint: { value: paint },
      uRelief: { value: relief },
      uScale: { value: scales },
      uDayMap: { value: maps.day },
      uLampMap: { value: maps.lamp },
      uEnvDay: { value: maps.envDay },
      uEnvLamp: { value: maps.envLamp },
      uRange: { value: new Vector3(maps.range.day, maps.range.lamp, maps.range.env) },
      uLampTint: { value: new Vector3(...room.lampTint) },
      uCell: { value: [room.cell % 4, Math.floor(room.cell / 4)] },
      uBoxLow: { value: new Vector3(-room.w / 2 - far, 0, -2.6 - far) },
      uBoxHigh: { value: new Vector3(room.w / 2 + far, room.h + far, 2.5 + far) },
      uProbeDay: { value: toVectors(room.probe.day) },
      uProbeLamp: { value: toVectors(room.probe.lamp) },
      uTint: { value: new Color(1, 1, 1) },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
    },
  });
  if (kind === 'ghost' || kind === 'glass') {
    material.transparent = true;
    material.depthWrite = false;
  }
  return material;
}

/** Shadows of leaves: cut out like the leaves themselves. */
export function leafShadow(maps: SurfaceMaps): MeshDepthMaterial {
  const material = new MeshDepthMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uRelief'] = { value: maps.relief };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 surface;\nvarying vec2 vTexture;\nflat varying vec4 vSurface;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTexture = uv;\nvSurface = surface;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uRelief;\nvarying vec2 vTexture;\nflat varying vec4 vSurface;',
      )
      .replace(
        '#include <map_fragment>',
        'if ( mod( floor( vSurface.w * 0.5 ), 2.0 ) > 0.5 && textureLod( uRelief, vec3( vTexture.x, 1.0 - vTexture.y, vSurface.x ), 1.0 ).b < 0.45 ) discard;',
      );
  };
  return material;
}

export interface FacadeLight {
  /** Light of the sky on the concrete. */
  uSky: IUniform<Color>;
}

/** Concrete and steel of the building itself, in page pixels. */
export function facadeMaterial(
  maps: SurfaceMaps,
  options: {
    color: string;
    layer: number;
    size: number;
    strength: number;
    rough: number;
    glow?: IUniform<Color>;
  },
  light: FacadeLight,
): ShaderMaterial {
  return new ShaderMaterial({
    name: 'facade',
    defines: { LAYERS: maps.scales.length },
    lights: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      ...light,
      uPaint: { value: maps.paint },
      uRelief: { value: maps.relief },
      uColor: { value: new Color(options.color) },
      uGlow: options.glow ?? { value: new Color(0, 0, 0) },
      uLayer: { value: options.layer },
      uSize: { value: options.size },
      uStrength: { value: options.strength },
      uRough: { value: options.rough },
      uTurn: { value: new Matrix4() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPlace;
      varying vec3 vTurn;
      #include <common>
      #include <shadowmap_pars_vertex>
      void main() {
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        vec4 worldPosition = modelMatrix * vec4( transformed, 1.0 );
        #include <shadowmap_vertex>
        vPlace = worldPosition.xyz;
        vTurn = transformedNormal;
      }`,
    fragmentShader: /* glsl */ `
      precision highp sampler2DArray;
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      ${SOFTEN}
      varying vec3 vPlace;
      varying vec3 vTurn;
      uniform sampler2DArray uPaint, uRelief;
      uniform vec3 uSky, uColor, uGlow;
      uniform float uLayer, uSize, uStrength, uRough;
      void main() {
        vec3 N = normalize( vTurn );
        vec3 side = abs( N );
        vec2 at = side.z > 0.6 ? vPlace.xy : side.y > 0.6 ? vPlace.xz : vPlace.zy;
        vec3 grain = texture( uPaint, vec3( at / uSize, uLayer ) ).rgb * 2.0;
        vec2 bend = texture( uRelief, vec3( at / uSize, uLayer ) ).rg * 2.0 - 1.0;
        vec3 color = uColor * mix( vec3( 1.0 ), grain, uStrength );
        N = normalize( N + vec3( bend * uStrength, 0.0 ) );
        vec3 V = normalize( cameraPosition - vPlace );
        vec3 result = color * uSky * ( 0.78 + 0.22 * N.y );
        result += uSky * 0.35 * ( 1.0 - uRough ) * pow( 1.0 - abs( dot( N, V ) ), 3.0 );
        #if NUM_DIR_LIGHTS > 0
          vec3 sun = directionalLights[ 0 ].direction;
          float reach = max( dot( N, sun ), 0.0 );
          #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            DirectionalLightShadow s = directionalLightShadows[ 0 ];
            if ( reach > 0.0 && receiveShadow ) reach *= soften( directionalShadowMap[ 0 ], s.shadowMapSize, s.shadowBias, vDirectionalShadowCoord[ 0 ] );
          #endif
          float shine = pow( max( dot( N, normalize( V + sun ) ), 0.0 ), 60.0 ) * ( 1.0 - uRough );
          result += directionalLights[ 0 ].color * reach * ( color * RECIPROCAL_PI + shine * 0.12 );
        #endif
        gl_FragColor = vec4( result + uGlow, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 200.0;
      }`,
  });
}
