// raw.bin + raw.json -> building.bin (meshopt streams, then gzip) + building.json
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder as E } from 'meshoptimizer';
await E.ready;
const out = process.argv[2],
  raw = readFileSync('raw.bin'),
  meta = JSON.parse(readFileSync('raw.json', 'utf8'));
const strides = [8, 4, 4, 4, 4, 4],
  chunks = [];
let at = 0;
const push = (b) => {
  const o = at;
  chunks.push(b);
  at += b.length;
  const pad = -at & 3;
  if (pad) {
    chunks.push(new Uint8Array(pad));
    at += pad;
  }
  return [o, b.length];
};
for (const m of meta.meshes) {
  const slice = ([o, l]) => new Uint8Array(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + l));
  const index = new Uint32Array(slice(m.raw[6]).buffer);
  const [remap, unique] = E.reorderMesh(index, true, true);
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
    s.push(push(E.encodeVertexBuffer(dst, unique, st)));
  }
  s.push(push(E.encodeIndexBuffer(new Uint8Array(index.buffer), index.length, 4)));
  m.n = unique;
  m.s = s;
  delete m.raw;
}
writeFileSync(out + 'building.bin', gzipSync(Buffer.concat(chunks), { level: 9 }));
writeFileSync(out + 'building.json', JSON.stringify(meta));
console.log('bin', at, 'meshes', meta.meshes.length);
