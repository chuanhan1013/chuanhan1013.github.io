/**
 * Builds public/assets/models/fr3.glb from the Franka FR3 meshes in MuJoCo Menagerie.
 * Usage: node convert.mjs <menagerie>/franka_fr3 <out.glb>
 * One node per link (link0…link7), in the link's own frame; meshes are merged by material and
 * simplified. Joint transforms live in src/arm/kinematics.ts.
 */
import { readFileSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, join, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [src, out] = process.argv.slice(2);
const RATIO = Number(process.env.RATIO ?? 0.12);
const ERROR = Number(process.env.ERROR ?? 0.004); // relative to the part's size
const CREASE = 38; // degrees
const xml = readFileSync(`${src}/fr3.xml`, 'utf8');
/** link -> [mesh, material] from the visual geoms. */
const links = Array.from({ length: 8 }, () => []);
for (const line of xml.split('\n')) {
  if (!line.includes('class="visual"') || !line.includes('<geom')) continue;
  const mesh = /mesh="([^"]+)"/.exec(line)?.[1];
  const material = /material="([^"]+)"/.exec(line)?.[1];
  if (mesh && material) links[Number(mesh[4])].push([mesh, material]);
}

/** Positions only, welded: normals are rebuilt after simplification. */
function parseObj(text) {
  const v = [],
    map = [],
    pos = [],
    idx = [],
    seen = new Map();
  for (const line of text.split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') {
      const xyz = p.slice(1, 4).map(Number);
      const key = xyz.map((x) => Math.round(x * 1e6)).join();
      if (!seen.has(key)) {
        seen.set(key, pos.length / 3);
        pos.push(...xyz);
      }
      map.push(seen.get(key));
      v.push(0);
    } else if (p[0] === 'f') {
      const f = p.slice(1).map((key) => map[Number(key.split('/')[0]) - 1]);
      for (let i = 1; i < f.length - 1; i++)
        if (f[0] !== f[i] && f[i] !== f[i + 1] && f[0] !== f[i + 1]) idx.push(f[0], f[i], f[i + 1]);
    }
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

/** Smooth normals, split where neighbouring faces meet at more than CREASE. */
function creaseNormals(pos, idx) {
  const cos = Math.cos((CREASE * Math.PI) / 180),
    nf = idx.length / 3;
  const fn = new Float32Array(nf * 3),
    area = new Float32Array(nf),
    byVertex = new Map();
  for (let f = 0; f < nf; f++) {
    const [a, b, c] = [idx[3 * f] * 3, idx[3 * f + 1] * 3, idx[3 * f + 2] * 3];
    const u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]),
      w = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n) || 1;
    area[f] = l;
    for (let k = 0; k < 3; k++) {
      fn[3 * f + k] = n[k] / l;
      const q = idx[3 * f + k];
      if (byVertex.has(q)) byVertex.get(q).push(f);
      else byVertex.set(q, [f]);
    }
  }
  const P = [],
    N = [],
    I = [],
    seen = new Map();
  for (let f = 0; f < nf; f++)
    for (let k = 0; k < 3; k++) {
      const q = idx[3 * f + k],
        n = [0, 0, 0];
      for (const g of byVertex.get(q)) {
        const dot = fn[3 * f] * fn[3 * g] + fn[3 * f + 1] * fn[3 * g + 1] + fn[3 * f + 2] * fn[3 * g + 2];
        if (dot >= cos) for (let c = 0; c < 3; c++) n[c] += fn[3 * g + c] * area[g];
      }
      const l = Math.hypot(...n) || 1;
      for (let c = 0; c < 3; c++) n[c] /= l;
      const key = `${q}/${n.map((x) => Math.round(x * 64)).join()}`;
      if (!seen.has(key)) {
        seen.set(key, P.length / 3);
        P.push(pos[3 * q], pos[3 * q + 1], pos[3 * q + 2]);
        N.push(...n);
      }
      I.push(seen.get(key));
    }
  return { pos: new Float32Array(P), nor: new Float32Array(N), idx: new Uint32Array(I) };
}

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('fr3');
const mats = {};
/** Distinct colours keep the materials apart; the page replaces them by name. */
const material = (name) =>
  (mats[name] ??= doc
    .createMaterial(name)
    .setBaseColorFactor([(Object.keys(mats).length + 1) / 16, 0, 0, 1]));
let before = 0,
  after = 0;
links.forEach((geoms, i) => {
  const mesh = doc.createMesh(`link${i}`);
  for (const [name, mat] of geoms) {
    const raw = parseObj(readFileSync(`${src}/assets/${name}.obj`, 'utf8'));
    const t0 = raw.idx.length / 3;
    const target = Math.max(3 * Math.floor(t0 * RATIO), 300);
    const small = t0 > 300 ? MeshoptSimplifier.simplify(raw.idx, raw.pos, 3, target, ERROR)[0] : raw.idx;
    const g = creaseNormals(raw.pos, small);
    const prim = doc
      .createPrimitive()
      .setMaterial(material(mat))
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(g.pos).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(g.nor).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(g.idx).setBuffer(buffer));
    const t1 = prim.getIndices().getCount() / 3;
    before += t0;
    after += t1;
    console.log(name.padEnd(9), mat.padEnd(13), t0, '->', t1);
    mesh.addPrimitive(prim);
  }
  scene.addChild(doc.createNode(`link${i}`).setMesh(mesh));
});
await doc.transform(
  join({ keepNamed: true }),
  dedup(),
  prune(),
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10 }),
);
await new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  .write(out, doc);
console.log('triangles', before, '->', after);
