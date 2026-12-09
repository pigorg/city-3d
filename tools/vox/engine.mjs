// Motore voxel condiviso: modelli a cubetti, mesher con facce visibili + occlusione negli angoli, scrittura .glb per Godot.
import fs from 'fs';

// chiave di un cubetto: coordinate da -2048 a 2047 su ogni asse
export const K = (x, y, z) => ((x + 2048) * 4096 + (y + 2048)) * 4096 + (z + 2048);
export const unK = k => [Math.floor(k / 16777216) - 2048, Math.floor(k / 4096) % 4096 - 2048, k % 4096 - 2048];
let seed = 7;
export const setSeed = s => { seed = s; };
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export const tint = (c, k) => { const r = Math.min(255, ((c >> 16) & 255) * k) | 0, g = Math.min(255, ((c >> 8) & 255) * k) | 0, b = Math.min(255, (c & 255) * k) | 0; return (r << 16) | (g << 8) | b; };

export class Vox {
  constructor() { this.m = new Map(); }
  set(x, y, z, c, e = false) { this.m.set(K(x, y, z), (e ? 0x1000000 : 0) | c); }
  del(x, y, z) { this.m.delete(K(x, y, z)); }
  has(x, y, z) { return this.m.has(K(x, y, z)); }
  box(x0, y0, z0, x1, y1, z1, c, e = false) { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) this.set(x, y, z, typeof c === 'function' ? c(x, y, z) : c, e); }
  clear(x0, y0, z0, x1, y1, z1) { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) this.del(x, y, z); }
}

const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] }, { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] }, { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] }, { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];
for (const f of FACES) {                                    // vertici in senso antiorario visti da fuori
  const [a, b, c] = f.c, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (cr[0] * f.n[0] + cr[1] * f.n[1] + cr[2] * f.n[2] < 0) f.c.reverse();
  f.ax = [0, 1, 2].filter(q => f.n[q] === 0);
}
const AO = [1, 0.78, 0.63, 0.5];

/* Restituisce le facce visibili del modello: { quads: Float32Array [x,y,z]*4 per faccia, cols: Uint8Array rgba*4, glow: Uint8Array (1 per faccia), min, max } */
export function meshVox(vox, S, opts = {}) {
  // 1) facce visibili con colore per vertice (occlusione negli angoli); 2) fusione "greedy" delle facce vicine identiche in rettangoli
  const ins = opts.inside, occ = (x, y, z) => vox.m.has(K(x, y, z)) || (ins ? ins(x, y, z) : false), noise = opts.noise !== false && !opts.flat, nb = opts.nb ?? 1;   // nb: il rumore di colore cambia ogni 2^nb cubetti (le facce uguali si fondono)
  const groups = new Map(), single = [];
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  const o = [0, 0, 0], p = [0, 0, 0], v3 = [0, 0, 0];
  for (const [k, val] of vox.m) {
    const z = k % 4096 - 2048, y = Math.floor(k / 4096) % 4096 - 2048, x = Math.floor(k / 16777216) - 2048;
    if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z; if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z;
    const e = val >= 0x1000000 ? 1 : 0, c = val & 0xffffff, nz = noise ? 0.93 + hash(x >> nb, y >> nb, z >> nb) * 0.1 : 1;
    const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
    v3[0] = x; v3[1] = y; v3[2] = z;
    for (let fi = 0; fi < 6; fi++) {
      const f = FACES[fi];
      if (opts.noBottom && f.n[1] < 0) continue;
      if (occ(x + f.n[0], y + f.n[1], z + f.n[2])) continue;
      o[0] = x + f.n[0]; o[1] = y + f.n[1]; o[2] = z + f.n[2];
      const a0 = f.ax[0], a1 = f.ax[1], cols = [];
      for (const cc of f.c) {
        let ao = 0;
        if (!e) {
          const s0 = cc[a0] ? 1 : -1, s1 = cc[a1] ? 1 : -1;
          p[0] = o[0]; p[1] = o[1]; p[2] = o[2]; p[a0] += s0; const q1 = occ(p[0], p[1], p[2]);
          p[0] = o[0]; p[1] = o[1]; p[2] = o[2]; p[a1] += s1; const q2 = occ(p[0], p[1], p[2]);
          p[a0] += s0; const q3 = occ(p[0], p[1], p[2]);
          ao = q1 && q2 ? 3 : (q1 ? 1 : 0) + (q2 ? 1 : 0) + (q3 ? 1 : 0);
        }
        const k2 = e ? 1.15 : AO[ao] * nz;
        cols.push(((Math.min(255, r * k2 * 255) | 0) << 16) | ((Math.min(255, g * k2 * 255) | 0) << 8) | (Math.min(255, b * k2 * 255) | 0));
      }
      const na = [0, 1, 2].find(q => f.n[q] !== 0), plane = v3[na] + (f.n[na] > 0 ? 1 : 0);
      const rec = { fi, u: v3[a0], v: v3[a1], plane, cols, e };
      if (opts.greedy !== false && cols[0] === cols[1] && cols[0] === cols[2] && cols[0] === cols[3]) {
        const gk = fi + '|' + plane + '|' + e; if (!groups.has(gk)) groups.set(gk, new Map()); groups.get(gk).set((rec.u + 4096) * 16384 + rec.v + 4096, rec);
      } else single.push(rec);
    }
  }
  const pos = [], col = [], glow = [];
  const emit = (fi, plane, u0, u1, v0, v1, cols, e) => {
    const f = FACES[fi], na = [0, 1, 2].find(q => f.n[q] !== 0), a0 = f.ax[0], a1 = f.ax[1];
    f.c.forEach((cc, i) => { const q = [0, 0, 0]; q[na] = plane; q[a0] = cc[a0] ? u1 : u0; q[a1] = cc[a1] ? v1 : v0; pos.push(q[0] * S, q[1] * S, q[2] * S);
      const c = cols[i]; col.push((c >> 16) & 255, (c >> 8) & 255, c & 255, 255); });
    glow.push(e);
  };
  for (const r of single) emit(r.fi, r.plane, r.u, r.u + 1, r.v, r.v + 1, r.cols, r.e);
  for (const [gk, cells] of groups) {                                   // rettangoli massimi di facce con lo stesso colore
    const [fi, plane, e] = gk.split('|').map(Number), done = new Set();
    const keys = [...cells.keys()].sort((a, b) => a - b);
    for (const key of keys) {
      if (done.has(key)) continue;
      const r0 = cells.get(key), c = r0.cols[0], u0 = r0.u, v0 = r0.v;
      const same = (u, v) => { const kk = (u + 4096) * 16384 + v + 4096, q = cells.get(kk); return q && !done.has(kk) && q.cols[0] === c; };
      let v1 = v0 + 1; while (same(u0, v1)) v1++;
      let u1 = u0 + 1; grow: while (true) { for (let v = v0; v < v1; v++) if (!same(u1, v)) break grow; u1++; }
      for (let u = u0; u < u1; u++) for (let v = v0; v < v1; v++) done.add((u + 4096) * 16384 + v + 4096);
      emit(fi, plane, u0, u1, v0, v1, [c, c, c, c], e);
    }
  }
  return { pos, col, glow, min: mn.map(v => v * S), max: mx.map((v, i) => (v + 1) * S), stats: { single: single.length, grouped: [...groups.values()].reduce((a, g) => a + g.size, 0) } };
}

/* Versione a cubetti doppi per la distanza (LOD): ogni blocco 2×2×2 diventa un cubetto col colore più frequente */
export function downsample(vox, f = 2) {                                  // cubetti 2× più grandi: colore MEDIO del gruppo (niente puntinato da lontano)
  if (f > 2) return downsample(downsample(vox, 2), f / 2);
  const acc = new Map(), out = new Vox();
  for (const [k, val] of vox.m) {
    const z = k % 4096 - 2048, y = Math.floor(k / 4096) % 4096 - 2048, x = Math.floor(k / 16777216) - 2048;
    const kk = K(Math.floor(x / 2), Math.floor(y / 2), Math.floor(z / 2));
    let a = acc.get(kk); if (!a) { a = [0, 0, 0, 0, 0, 0]; acc.set(kk, a); }
    if (val >= 0x1000000) { a[4]++; a[5] = val; } else { a[0] += (val >> 16) & 255; a[1] += (val >> 8) & 255; a[2] += val & 255; a[3]++; }
  }
  const q = c => Math.min(255, Math.round(c / 6) * 6);
  for (const [kk, a] of acc) {
    if (a[4] >= 2 || a[3] === 0) { out.m.set(kk, a[5]); continue; }
    out.m.set(kk, (q(a[0] / a[3]) << 16) | (q(a[1] / a[3]) << 8) | q(a[2] / a[3]));
  }
  return out;
}

/* ---------- scrittura .glb (glTF binario): due materiali, "vox" (illuminato) e "glow" (luminoso, non illuminato) ---------- */
// parts: [{ name, pos: number[] (vertici, 4 per faccia), col: number[] (rgba 0-255), glow: number[] (per faccia) }]
export function writeGLB(file, parts) {
  const bufs = [], bufferViews = [], accessors = [], meshes = [], nodes = [];
  let off = 0;
  const push = (arr, target) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const pad = (4 - (b.length % 4)) % 4; bufs.push(b, Buffer.alloc(pad)); bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); off += b.length + pad; return bufferViews.length - 1; };
  for (const part of parts) {
    const prims = [];
    for (const g of [0, 1]) {
      const faces = []; for (let i = 0; i < part.glow.length; i++) if (part.glow[i] === g) faces.push(i);
      if (!faces.length) continue;
      for (let c0 = 0; c0 < faces.length; c0 += 16000) {                     // al massimo 64000 vertici per blocco (indici a 16 bit)
        const chunk = faces.slice(c0, c0 + 16000), nv = chunk.length * 4;
        const P = new Float32Array(nv * 3), C = new Uint8Array(nv * 4), I = new Uint16Array(chunk.length * 6);
        const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        chunk.forEach((fi, j) => {
          for (let v = 0; v < 4; v++) { for (let a = 0; a < 3; a++) { const val = part.pos[(fi * 4 + v) * 3 + a]; P[(j * 4 + v) * 3 + a] = val; if (val < mn[a]) mn[a] = val; if (val > mx[a]) mx[a] = val; } for (let a = 0; a < 4; a++) C[(j * 4 + v) * 4 + a] = part.col[(fi * 4 + v) * 4 + a]; }
          const b = j * 4; I.set([b, b + 1, b + 2, b, b + 2, b + 3], j * 6);
        });
        const vp = push(P, 34962), vc = push(C, 34962), vi = push(I, 34963);
        accessors.push({ bufferView: vp, componentType: 5126, count: nv, type: 'VEC3', min: mn, max: mx });
        accessors.push({ bufferView: vc, componentType: 5121, normalized: true, count: nv, type: 'VEC4' });
        accessors.push({ bufferView: vi, componentType: 5123, count: I.length, type: 'SCALAR' });
        const n = accessors.length;
        prims.push({ attributes: { POSITION: n - 3, COLOR_0: n - 2 }, indices: n - 1, material: g, mode: 4 });
      }
    }
    if (!prims.length) continue;
    meshes.push({ name: part.name, primitives: prims });
    nodes.push({ name: part.name, mesh: meshes.length - 1, ...(part.translation ? { translation: part.translation } : {}) });
  }
  const json = {
    asset: { version: '2.0', generator: 'mini-city voxel tool' }, extensionsUsed: ['KHR_materials_unlit'],
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes,
    materials: [{ name: 'vox', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } },
      { name: 'glow', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, extensions: { KHR_materials_unlit: {} } }],
    accessors, bufferViews, buffers: [{ byteLength: off }],
  };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(bufs);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4E4F534A, 4);
  const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004E4942, 4);
  fs.writeFileSync(file, Buffer.concat([head, h1, js, h2, bin]));
  return { faces: parts.reduce((s, p) => s + p.glow.length, 0), bytes: 12 + 16 + js.length + bin.length };
}

/* Ingrandisce un modello: ogni cubetto diventa f×f×f cubetti (per oggetti semplici portati alla nuova risoluzione) */
export function upsample(vox, f = 2) {
  const out = new Vox();
  for (const [k, val] of vox.m) { const [x, y, z] = unK(k); for (let a = 0; a < f; a++) for (let b = 0; b < f; b++) for (let c = 0; c < f; c++) out.m.set(K(x * f + a, y * f + b, z * f + c), val); }
  return out;
}
