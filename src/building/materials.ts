/**
 * Materials for the building. The light was calculated once in Blender (Cycles) and stored:
 *   - fixed parts carry two light maps, one for daylight and one for the lamps;
 *   - moving parts read the light that reaches the middle of their room from six directions
 *     (an "ambient cube").
 * Direct sunlight and its shadows are live, so the robots cast real shadows on the stored light.
 * Vertex colours hold the paint; their alpha holds how much a surface glows.
 */
import {
  Color,
  CustomToneMapping,
  DataTexture,
  MeshLambertMaterial,
  MeshStandardMaterial,
  ShaderChunk,
  Vector3,
  type IUniform,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three';

/** AgX with a little more contrast and colour than the neutral look. */
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    vec3 c = sRGBTransferEOTFInverse( AgXToneMapping( color ) );
    c = mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, 1.28 );
    c = clamp( ( c - 0.5 ) * 1.16 + 0.5, 0.0, 1.0 );
    return c * ( c * ( c * 0.305306011 + 0.682171111 ) + 0.012522878 );
  }
`,
).replace(
  'vec3 AgXToneMapping( vec3 color ) {',
  `vec3 sRGBTransferEOTFInverse( vec3 c ) {
    return mix( 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, 12.92 * c, vec3( lessThan( c, vec3( 0.0031308 ) ) ) );
  }
  vec3 AgXToneMapping( vec3 color ) {`,
);
export const toneMapping = CustomToneMapping;

/** Brightness of one room; the values move when the lights change. */
export interface RoomLight {
  day: IUniform<number>;
  lamp: IUniform<number>;
  glow: IUniform<number>;
}
export const roomLight = (): RoomLight => ({ day: { value: 1 }, lamp: { value: 0.3 }, glow: { value: 0.6 } });

const PAINT = `
  #ifdef USE_COLOR
    diffuseColor.rgb *= vColor.rgb;
  #endif`;
const GLOW = `
  #include <emissivemap_fragment>
  #ifdef USE_COLOR_ALPHA
    totalEmissiveRadiance += vColor.rgb * vColor.a * 8.0 * uGlow;
  #endif`;

function patch(
  shader: WebGLProgramParametersWithUniforms,
  uniforms: Record<string, IUniform>,
  head: string,
  light: string,
): void {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${head}`)
    .replace('#include <color_fragment>', PAINT)
    .replace('#include <emissivemap_fragment>', GLOW)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${light}`);
}

export interface LightMaps {
  day: Texture;
  lamp: Texture;
  range: { day: number; lamp: number };
}

/** Walls, floors and furniture. */
export function fixedMaterial(maps: LightMaps, light: RoomLight): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.customProgramCacheKey = () => 'building-fixed';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = uv;');
    patch(
      shader,
      {
        uDayMap: { value: maps.day },
        uLampMap: { value: maps.lamp },
        uRange: { value: [maps.range.day, maps.range.lamp] },
        uDay: light.day,
        uLamp: light.lamp,
        uGlow: light.glow,
      },
      `varying vec2 vLight;
      uniform sampler2D uDayMap, uLampMap;
      uniform float uRange[2];
      uniform float uDay, uLamp, uGlow;`,
      // stored as a square root, so dark tones keep their steps
      `vec3 dayTexel = texture2D( uDayMap, vLight ).rgb;
      vec3 lampTexel = texture2D( uLampMap, vLight ).rgb;
      irradiance += PI * ( dayTexel * dayTexel * uRange[0] * uDay + lampTexel * lampTexel * uRange[1] * uLamp );`,
    );
  };
  return material;
}

/** Light arriving from +x, −x, +y, −y, +z, −z. */
export type Probe = [number, number, number][];
const toVectors = (probe: Probe) => probe.map((c) => new Vector3(...c));

/** Robots, balls and everything else that moves. */
export function movingMaterial(
  probe: { day: Probe; lamp: Probe },
  light: RoomLight,
  roughness = 0.42,
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness });
  material.customProgramCacheKey = () => 'building-moving';
  const uniforms = {
    uProbeDay: { value: toVectors(probe.day) },
    uProbeLamp: { value: toVectors(probe.lamp) },
    uDay: light.day,
    uLamp: light.lamp,
    uGlow: light.glow,
  };
  material.onBeforeCompile = (shader) =>
    patch(
      shader,
      uniforms,
      `uniform vec3 uProbeDay[6];
      uniform vec3 uProbeLamp[6];
      uniform float uDay, uLamp, uGlow;
      vec3 probeLight( vec3 n ) {
        vec3 w = n * n;
        vec3 d = w.x * ( n.x > 0.0 ? uProbeDay[0] : uProbeDay[1] ) + w.y * ( n.y > 0.0 ? uProbeDay[2] : uProbeDay[3] ) + w.z * ( n.z > 0.0 ? uProbeDay[4] : uProbeDay[5] );
        vec3 l = w.x * ( n.x > 0.0 ? uProbeLamp[0] : uProbeLamp[1] ) + w.y * ( n.y > 0.0 ? uProbeLamp[2] : uProbeLamp[3] ) + w.z * ( n.z > 0.0 ? uProbeLamp[4] : uProbeLamp[5] );
        return ( d * uDay + l * uLamp ) * 1.45;
      }`,
      // a little more light than the walls get, so the robots stand out;
      // the camera never turns, so view space and world space share their axes
      `irradiance += PI * probeLight( normal );
      radiance += probeLight( reflect( - geometryViewDir, normal ) );`,
    );
  return material;
}

/** The concrete frame: plain paint under an even sky. */
export function frameMaterial(color: string, sky: IUniform<Color>): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ color });
  material.customProgramCacheKey = () => 'building-frame';
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uSky'] = sky;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSky;')
      .replace(
        '#include <lights_fragment_maps>',
        '#include <lights_fragment_maps>\nirradiance += PI * uSky * ( 0.75 + 0.25 * normal.y );',
      );
  };
  return material;
}

/** Stand-in while the light maps load. */
export function flatTexture(value: number): DataTexture {
  const texture = new DataTexture(new Uint8Array([value, value, value, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}
