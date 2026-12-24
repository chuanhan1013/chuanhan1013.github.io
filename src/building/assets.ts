/** Loads the building: compressed meshes, stored light, scanned materials and robots. */
import {
  BufferAttribute,
  BufferGeometry,
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Probe, SurfaceMaps } from './materials';

/** Offset and length in building.bin; 0 when all values are zero. */
type Stream = [number, number] | 0;
interface MeshSpec {
  n: number;
  i: number;
  lo: [number, number, number];
  size: number;
  uv: number;
  s: Stream[];
  /** Clothes that change: how many indices belong to the first set only, to both, to the second only. */
  sets?: [number, number, number];
}
interface Place {
  t: [number, number, number];
  q: [number, number, number, number];
  s: number;
}
export interface NodeSpec extends Place {
  mesh: number;
  r?: number;
  glass?: boolean;
  /** Balls (x, y, z, radius) that stand for this thing where it keeps soft light away. */
  shade?: [number, number, number, number][];
}
export interface RobotSpec extends Place {
  model: string;
  pose: number[];
  ghost: boolean;
  outfit?: 'sport';
}
export interface RoomSpec {
  w: number;
  h: number;
  scale: number;
  cell: number;
  parts: number[];
  nodes: Record<string, NodeSpec>;
  robots: RobotSpec[];
  probe: { day: Probe; lamp: Probe };
  lampTint: [number, number, number];
}
export interface BodySpec {
  /** Parent body, or −1. */
  p: number;
  t: [number, number, number];
  q: [number, number, number, number];
  /** Joint: name, axis, address in the joint vector. */
  j?: [string, [number, number, number], number];
}
export interface RobotModel {
  geometry: BufferGeometry;
  /** The same points in his basketball kit. */
  sport?: BufferGeometry;
  bodies: BodySpec[];
  /** One skin over all joints, stored as the whole figure stands; else every part in its body's frame. */
  whole?: boolean;
}
export interface Motion {
  rest: number[];
  cols: number[];
  frames: number[][];
}
interface Meta {
  rooms: Record<string, RoomSpec>;
  robots: Record<string, { mesh: number; bodies: BodySpec[]; whole?: boolean }>;
  motions: Record<string, Motion>;
  sign: { mesh: number; cap: number; low: number };
  range: { day: number; lamp: number; env: number };
  layers: number[];
  names: Record<string, number>;
  columns: number;
  meshes: MeshSpec[];
}
export interface Assets {
  meta: Meta;
  mesh: (index: number) => BufferGeometry;
  robots: Map<string, RobotModel>;
  maps: SurfaceMaps;
  /** The most balls that any room has (see NodeSpec.shade). */
  balls: number;
}

const BASE = '/assets/building/';
/** The version keeps a browser from mixing files of two releases (astro.config.mjs). */
const address = (file: string): string => `${BASE}${file}?v=${import.meta.env.BUILDING}`;
const STRIDES = [8, 4, 4, 4, 4, 4] as const;

function decode(bin: Uint8Array, spec: MeshSpec): BufferGeometry {
  const { n, s } = spec;
  const stream = (k: number): Uint8Array => {
    const stride = STRIDES[k] ?? 4;
    const out = new Uint8Array(n * stride);
    const at = s[k];
    if (at) MeshoptDecoder.decodeVertexBuffer(out, n, stride, bin.subarray(at[0], at[0] + at[1]));
    return out;
  };
  const geometry = new BufferGeometry();
  const place = new Uint16Array(stream(0).buffer);
  const position = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++)
      position[i * 3 + k] = (spec.lo[k] ?? 0) + ((place[i * 4 + k] ?? 0) / 65535) * spec.size;
  const texture = new Float32Array(n * 2);
  const uv = new Int16Array(stream(2).buffer);
  for (let i = 0; i < n * 2; i++) texture[i] = ((uv[i] ?? 0) / 32767) * spec.uv;
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(new Int8Array(stream(1).buffer), 4, true));
  geometry.setAttribute('uv', new BufferAttribute(texture, 2));
  geometry.setAttribute('light', new BufferAttribute(new Uint16Array(stream(3).buffer), 2, true));
  geometry.setAttribute('paint', new BufferAttribute(stream(4), 4, true));
  geometry.setAttribute('surface', new BufferAttribute(stream(5), 4));
  const at = s[6];
  const index = new Uint32Array(spec.i);
  if (at)
    MeshoptDecoder.decodeIndexBuffer(
      new Uint8Array(index.buffer),
      spec.i,
      4,
      bin.subarray(at[0], at[0] + at[1]),
    );
  geometry.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(index) : index, 1));
  return geometry;
}
/** The figure in its everyday clothes and in its kit: two parts of one list of triangles. */
function outfits(geometry: BufferGeometry, [daily, both, kit]: [number, number, number]) {
  const sport = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) sport.setAttribute(name, attribute);
  sport.setIndex(geometry.index);
  sport.setDrawRange(daily, both + kit);
  geometry.setDrawRange(0, daily + both);
  return { geometry, sport };
}

/**
 * Robots keep the number of the moving body in the last surface value. Where a skin bends, a second
 * body (high byte) and its share (low byte) are in the second light value.
 */
function bones(geometry: BufferGeometry): BufferGeometry {
  const surface = geometry.getAttribute('surface').array as Uint8Array;
  const light = geometry.getAttribute('light').array as Uint16Array;
  const index = new Uint8Array(surface.length);
  const weight = new Uint8Array(surface.length);
  for (let i = 0; i < surface.length; i += 4) {
    const second = light[i / 2 + 1] ?? 0;
    index[i] = surface[i + 3] ?? 0;
    index[i + 1] = second >> 8;
    weight[i] = 255 - (second & 255);
    weight[i + 1] = second & 255;
    surface[i + 3] = 0;
  }
  geometry.setAttribute('skinIndex', new BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(weight, 4, true));
  return geometry;
}

/** Unpacks a gzip file; one that the server has already unpacked stays as it is. */
async function unpack(response: Response): Promise<Uint8Array> {
  const data = new Uint8Array(await response.arrayBuffer());
  if (data[0] !== 0x1f || data[1] !== 0x8b) return data;
  const plain = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(plain).arrayBuffer());
}

const idle = () => new Promise<void>((done) => setTimeout(done));

/**
 * On a contact sheet, compression lets the colour of the next picture into the outermost pixels, which
 * would show as a line wherever a material repeats: they keep their brightness and take their colour from
 * further inside.
 */
function cleanEdges(picture: Uint8ClampedArray, size: number): void {
  const EDGE = 8;
  const channel = (i: number) => picture[i] ?? 0;
  const bright = (i: number) => 0.3 * channel(i) + 0.59 * channel(i + 1) + 0.11 * channel(i + 2);
  const recolor = (to: number, from: number) => {
    const more = bright(to) - bright(from);
    for (let c = 0; c < 3; c++) picture[to + c] = channel(from + c) + more;
  };
  const at = (x: number, y: number) => (y * size + x) * 4;
  const last = size - 1;
  for (let n = 0; n < size; n++)
    for (let i = 0; i < EDGE; i++) {
      recolor(at(n, i), at(n, EDGE));
      recolor(at(n, last - i), at(n, last - EDGE));
    }
  for (let n = 0; n < size; n++)
    for (let i = 0; i < EDGE; i++) {
      recolor(at(i, n), at(EDGE, n));
      recolor(at(last - i, n), at(last - EDGE, n));
    }
}
/** Cuts a contact sheet of square pictures into the layers of one texture. */
async function layers(
  file: string,
  count: number,
  columns: number,
  color: boolean,
): Promise<DataArrayTexture> {
  const response = await fetch(address(file));
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  const sheet = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const size = sheet.width / columns;
  const data = new Uint8Array(size * size * 4 * count);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas');
  for (let i = 0; i < count; i++) {
    context.drawImage(sheet, -(i % columns) * size, -Math.floor(i / columns) * size);
    const picture = context.getImageData(0, 0, size, size).data;
    if (color) cleanEdges(picture, size);
    data.set(picture, i * size * size * 4);
    // stay out of the way of scrolling
    if (i % 2) await idle();
  }
  sheet.close();
  const texture = new DataArrayTexture(data, size, size, count);
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** `small` screens get half the texture size. */
export async function loadAssets(small: boolean): Promise<Assets> {
  const get = async (file: string): Promise<Response> => {
    const response = await fetch(address(file));
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return response;
  };
  /** A bitmap is unpacked in the background; an image element would be in the middle of the first frame. */
  const picture = async (file: string): Promise<Texture> => {
    const bitmap = await createImageBitmap(await (await get(file)).blob(), {
      imageOrientation: 'flipY',
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    });
    const texture = new Texture(bitmap);
    texture.flipY = false; // the bitmap is already upside down
    texture.generateMipmaps = false;
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
  const size = small ? 's' : 'l';
  /** The figure's own five pictures. */
  const FIGURE = 5;
  const figure = Promise.all([
    layers(`figure-paint-${size}.webp`, FIGURE, FIGURE, true),
    layers(`figure-relief-${size}.webp`, FIGURE, FIGURE, false),
  ]);
  const sheets = get('building.json')
    .then((r) => r.json() as Promise<Meta>)
    .then(async (meta) => ({
      meta,
      paint: await layers(`paint-${size}.webp`, meta.layers.length, meta.columns, true),
      relief: await layers(`relief-${size}.webp`, meta.layers.length, meta.columns, false),
    }));
  const [{ meta, paint, relief }, [skin, folds], bin, day, lamp, envDay, envLamp] = await Promise.all([
    sheets,
    figure,
    get('building.bin').then(unpack),
    picture('light-day.webp'),
    picture('light-lamp.webp'),
    picture('env-day.webp'),
    picture('env-lamp.webp'),
    MeshoptDecoder.ready,
  ]);
  const cache = new Map<number, BufferGeometry>();
  const mesh = (index: number): BufferGeometry => {
    const known = cache.get(index);
    if (known) return known;
    const spec = meta.meshes[index];
    if (!spec) throw new Error(`No mesh ${index}`);
    const geometry = decode(bin, spec);
    cache.set(index, geometry);
    return geometry;
  };
  const robots = new Map<string, RobotModel>();
  for (const [name, { mesh: index, ...model }] of Object.entries(meta.robots)) {
    const geometry = bones(mesh(index));
    const { sets } = meta.meshes[index] ?? {};
    robots.set(name, { ...model, ...(sets ? outfits(geometry, sets) : { geometry }) });
    await idle();
  }
  const balls = ({ nodes }: RoomSpec) =>
    Object.values(nodes).reduce((sum, node) => sum + (node.shade?.length ?? 0), 0);
  return {
    meta,
    mesh,
    robots,
    balls: Math.max(...Object.values(meta.rooms).map(balls)),
    maps: {
      paint,
      relief,
      scales: meta.layers,
      figure: { paint: skin, relief: folds, scales: Array<number>(FIGURE).fill(1) },
      day,
      lamp,
      envDay,
      envLamp,
      range: meta.range,
    },
  };
}
