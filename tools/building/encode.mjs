// raw.bin + raw.json -> shapes-<name>.bin (meshopt streams, then gzip) for every room and every robot + building.json
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder as E } from 'meshoptimizer';
import { owners } from './owners.mjs';
await E.ready;
const out = process.argv[2],
  raw = readFileSync('raw.bin'),
  meta = JSON.parse(readFileSync('raw.json', 'utf8'));
const strides = [8, 4, 4, 4, 4, 4],
  files = new Map(),
  owner = owners(meta);
/** Appends to a file; returns where. */
const push = (name, b) => {
  const file = files.get(name) ?? { chunks: [], at: 0 };
  files.set(name, file);
  const o = file.at;
  const pad = -b.length & 3;
  file.chunks.push(b, new Uint8Array(pad));
  file.at += b.length + pad;
  return [o, b.length];
};
for (const [number, m] of meta.meshes.entries()) {
  m.in = owner[number];
  const slice = ([o, l]) => new Uint8Array(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + l));
  const index = new Uint32Array(slice(m.raw[6]).buffer);
  const [remap, unique] = E.reorderMesh(index, true, true);
  if (m.sets) {
    // clothes that change: first what only the first set has, then what both have, then the rest
    const old = slice(m.sets);
    const of = new Uint8Array(unique);
    remap.forEach((to, from) => to !== 0xffffffff && (of[to] = old[from]));
    const triangles = [[], [], []];
    for (let t = 0; t < index.length; t += 3) triangles[of[index[t]]].push(...index.subarray(t, t + 3));
    index.set(triangles.flat());
    m.sets = triangles.map((list) => list.length);
  }
  const s = [];
  for (let k = 0; k < 6; k++) {
    const src = slice(m.raw[k]),
      st = strides[k],
      dst = new Uint8Array(unique * st);
    if (k > 1 && !src.some((x) => x)) {
      s.push(0);
      continue;
    } // all zero: left out
    for (let i = 0; i < m.n; i++)
      if (remap[i] !== 0xffffffff) dst.set(src.subarray(i * st, (i + 1) * st), remap[i] * st);
    s.push(push(m.in, E.encodeVertexBuffer(dst, unique, st)));
  }
  s.push(push(m.in, E.encodeIndexBuffer(new Uint8Array(index.buffer), index.length, 4)));
  m.n = unique;
  m.s = s;
  delete m.raw;
}
for (const [name, { chunks }] of files)
  writeFileSync(`${out}shapes-${name}.bin`, gzipSync(Buffer.concat(chunks), { level: 9 }));
writeFileSync(out + 'building.json', JSON.stringify(meta));
console.log('files', files.size, 'meshes', meta.meshes.length);
