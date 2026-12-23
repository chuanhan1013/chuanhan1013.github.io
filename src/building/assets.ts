/** Loads the building's files and the robots. */
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  Object3D,
  TextureLoader,
  type BufferGeometry,
  type Matrix4,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { LightMaps, Probe } from './materials';
import { makeTemplate, type RobotTemplate } from './robot';

export interface RobotSpec {
  model: string;
  q: number[];
  t: [number, number, number];
  r: [number, number, number, number];
  s: number;
  ghost: boolean;
}
export interface RoomSpec {
  w: number;
  h: number;
  scale: number;
  nodes: Record<string, { r?: number; glass?: boolean }>;
  robots: RobotSpec[];
  probe: { day: Probe; lamp: Probe };
}
export interface Motion {
  rest: number[];
  cols: number[];
  frames: number[][];
}
interface Meta {
  rooms: Record<string, RoomSpec>;
  motions: Record<string, Motion>;
  sign: { cap: number; low: number };
  range: { day: number; lamp: number };
}
export interface Assets {
  meta: Meta;
  rooms: Map<string, Object3D>;
  sign: Mesh;
  robots: Map<string, RobotTemplate>;
  maps: LightMaps;
}

const BASE = '/assets/building/';

/** All geometry under a node, in the node's own frame. */
export function meshOf(node: Object3D): { geometry: BufferGeometry; matrix: Matrix4 } | null {
  let found: { geometry: BufferGeometry; matrix: Matrix4 } | null = null;
  const walk = (o: Object3D, matrix: Matrix4) => {
    if (o instanceof Mesh && !found) found = { geometry: o.geometry as BufferGeometry, matrix };
    for (const child of o.children) {
      child.updateMatrix();
      walk(child, matrix.clone().multiply(child.matrix));
    }
  };
  walk(node, node.matrix.clone().identity());
  return found;
}

export async function loadAssets(): Promise<Assets> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const textures = new TextureLoader();
  const image = async (file: string): Promise<Texture> => {
    const texture = await textures.loadAsync(BASE + file);
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    return texture;
  };
  const [meta, building, robots, day, lamp] = await Promise.all([
    fetch(`${BASE}building.json`).then((r) => {
      if (!r.ok) throw new Error(`building.json: ${r.status}`);
      return r.json() as Promise<Meta>;
    }),
    loader.loadAsync(`${BASE}building.glb`),
    loader.loadAsync(`${BASE}robots.glb`),
    image('light-day.webp'),
    image('light-lamp.webp'),
  ]);
  const rooms = new Map<string, Object3D>();
  for (const key of Object.keys(meta.rooms)) {
    // GLTFLoader drops ":" from node names
    const node = building.scene.getObjectByName(`room${key}`);
    if (node) rooms.set(key, node);
  }
  const signNode = building.scene.getObjectByName('sign');
  const signMesh = signNode && meshOf(signNode);
  if (!signMesh) throw new Error('No sign in building.glb');
  const sign = new Mesh(signMesh.geometry);
  sign.applyMatrix4(signMesh.matrix);
  const templates = new Map<string, RobotTemplate>();
  for (const name of ['g1', 'fr3', 'ur5e', 'go2']) {
    const node = robots.scene.getObjectByName(name);
    if (node) templates.set(name, makeTemplate(node));
  }
  return { meta, rooms, sign, robots: templates, maps: { day, lamp, range: meta.range } };
}
