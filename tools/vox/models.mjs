// Modelli voxel dello stile "voxel definito" (stessi della bozza demo-voxel.html).
import { Vox, rnd, hash, tint, upsample } from './engine.mjs';

export const COL = { asph: 0x3a3b45, asph2: 0x34353e, line: 0xe8e4d8, walk: 0x8e8a84, walk2: 0x84807a, curb: 0xb9b4aa, plaza: 0xa39d94, grass: 0x4f8a3a, grass2: 0x5f9a42,
  wood: 0x6b4a32, wood2: 0x8a5f3c, glass: 0x22324c, frame: 0xece5d6, warm: 0xffc46a, cold: 0xcfe8ff, dark: 0x2b2c31, steel: 0x8d929c, concrete: 0xb5b0a8, white: 0xeeeeea };
const FLOWERS = [0xe8414f, 0xf28ab0, 0xffffff, 0xf4c542, 0xb58be0];

/* ---------- caratteri 5×7 per le insegne (lettere accentate comprese) ---------- */
const GLYPH = {
  A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', C: '01111100001000010000100001000001111', D: '11110100011000110001100011000111110',
  E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000', G: '01111100001000010111100011000101111', H: '10001100011000111111100011000110001',
  I: '11111001000010000100001000010011111', J: '00111000100001000010100101001001100', K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
  M: '10001110111010110101100011000110001', N: '10001110011010110011100011000110001', O: '01110100011000110001100011000101110', P: '11110100011000111110100001000010000',
  Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001', S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100',
  U: '10001100011000110001100011000101110', V: '10001100011000110001100010101000100', W: '10001100011000110101101011101110001', X: '10001100010101000100010101000110001',
  Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111', ' ': '00000000000000000000000000000000000', "'": '00100001000100000000000000000000000',
  '&': '01100100101010001000101011001001101', '-': '00000000000000011111000000000000000', '0': '01110100011001110101110011000101110', '1': '00100011000010000100001000010001110',
  '2': '01110100010000100010001000100011111', '3': '11110000010000101110000010000111110', '4': '00010001100101010010111110001000010', '5': '11111100001111000001000011000101110',
  'À': '01000001000111010001111111000110001', 'È': '01000001001111110000111001000011111', 'É': '00010001001111110000111001000011111', 'Ì': '01000001000111000100001000010001110',
  'Ò': '01000001000111010001100011000101110', 'Ù': '01000001001000110001100011000101110',
};
export function text(vox, str, x0, y0, z, col, e = true, vertical = false, sc = 1) {
  [...str.toUpperCase()].forEach((ch, i) => { const g = GLYPH[ch] || GLYPH[' ']; for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r * 5 + c] === '1')
    for (let a = 0; a < sc; a++) for (let b = 0; b < sc; b++) { if (vertical) vox.set(x0 + c * sc + a, y0 - (i * 8 + r) * sc - b, z, col, e); else vox.set(x0 + (i * 6 + c) * sc + a, y0 - r * sc - b, z, col, e); } });
}
export function signBoard(str, col, bg, vertical = false, sc = 1) {
  const v = new Vox(), L = [...str].length, w = (vertical ? 7 : L * 6 + 3) * sc, h = (vertical ? L * 8 + 3 : 11) * sc;
  v.box(0, 0, 0, w, h, 1, bg); text(v, str, 2 * sc, h - 2 * sc, 1, col, true, vertical, sc);
  for (let x = 0; x < w; x++) { v.set(x, 0, 1, col, true); v.set(x, h - 1, 1, col, true); } for (let y = 0; y < h; y++) { v.set(0, y, 1, col, true); v.set(w - 1, y, 1, col, true); }
  return v;
}


/* =====================================================================
   RISOLUZIONE: edifici e arredo 16 cubetti per metro (6,25 cm),
   persone e veicoli 32 per metro (3,125 cm). I colori variano a blocchi
   così le facce uguali si fondono e il gioco resta leggero.
   ===================================================================== */
export const SB = 1 / 16, SP = 1 / 32;

/* ---------- edifici (cubetti da 6,25 cm) ---------- */
export function building(o) {
  const v = new Vox(), W = Math.round(o.w * 16), D = Math.round(o.d * 16), FH = 48, H = o.floors * FH, trim = o.trim ?? COL.frame, R0 = H + 6;
  const base = o.base ?? 0x6f6a64, doorA = o.doorA !== undefined ? o.doorA * 2 : undefined, backDoorA = o.backDoorA !== undefined ? o.backDoorA * 2 : undefined;
  const faces = [
    { L: W, map: (a, d) => [a, D - 1 + d], front: true }, { L: W, map: (a, d) => [W - 1 - a, -d] },
    { L: D, map: (a, d) => [W - 1 + d, D - 1 - a] }, { L: D, map: (a, d) => [-d, a] }];
  const P = (f, a, y, d, c, e = false) => { const [x, z] = f.map(a, d); v.set(x, y, z, c, e); };
  const X = (f, a, y, d) => { const [x, z] = f.map(a, d); v.del(x, y, z); };
  const wallCol = (a, y, fi, L) => {
    if (y < 12) {                                                                  // zoccolo: blocchi di pietra 12×6 con fughe
      const row = Math.floor(y / 6), off = (row & 1) * 6;
      if (y % 6 === 5 || (a + off) % 12 === 0) return tint(base, 0.7);
      return tint(base, 0.86 + hash(Math.floor((a + off) / 12), row, fi) * 0.2);
    }
    if (o.plaster) {
      if ((a < 5 || a >= L - 5) && Math.floor(y / 8) % 2 === 0) return tint(trim, 0.93 + hash(a >> 3, y >> 3, fi) * 0.05);   // cantonali in pietra
      if (y < FH && y % 8 === 0) return tint(o.wall, 0.84);                                                                  // bugnato del piano terra
      return tint(o.wall, 0.95 + hash(a >> 2, y >> 2, fi) * 0.06);
    }
    const row = Math.floor(y / 3), off = (row & 1) * 3;                           // mattoni 6×2 con fughe di malta
    if (y % 3 === 2) return 0xb9b0a2;
    if ((a + off) % 7 === 6) return 0xaea597;
    const k = hash(Math.floor((a + off) / 7), row, fi + 9);
    return k < 0.07 ? tint(o.wall, 0.7) : tint(o.wall, 0.84 + k * 0.22);
  };
  faces.forEach((f, fi) => { for (let a = 0; a < f.L; a++) for (let y = 0; y < H; y++) P(f, a, y, 0, wallCol(a, y, fi, f.L)); });
  // marcapiano a ogni piano con piccoli dentelli
  for (let fl = 1; fl < o.floors; fl++) { const y = fl * FH; faces.forEach(f => { for (let a = -1; a <= f.L; a++) {
    P(f, a, y, 1, trim); P(f, a, y + 1, 1, tint(trim, 0.92)); P(f, a, y + 2, 1, tint(trim, 0.86)); P(f, a, y + 1, 2, trim); if (a % 4 < 2) P(f, a, y - 1, 1, tint(trim, 0.8)); } }); }

  function windowAt(f, a0, y0, front) {
    const WW = 16, WH = 26, lit = rnd() < (o.litRate ?? 0.55), cur = o.curtain ?? [0xd8c8a8, 0xc8463a, 0x8fb8d8][Math.floor(rnd() * 3)];
    const warm = rnd() < 0.8 ? COL.warm : COL.cold;
    for (let a = a0; a < a0 + WW; a++) for (let y = y0; y < y0 + WH; y++) {
      X(f, a, y, 0);
      const edge = a === a0 || a === a0 + WW - 1 || y === y0 || y === y0 + WH - 1, mull = (a === a0 + 7 || a === a0 + 8) && y > y0, tr = y === y0 + 18;
      if (edge || mull || tr) { P(f, a, y, 0, edge ? trim : tint(trim, 0.94)); continue; }
      if (lit) {
        const curtain = (a <= a0 + 3 || a >= a0 + WW - 4) && y < y0 + 18 && y > y0 + 1, tie = curtain && y === y0 + 9;
        P(f, a, y, -1, tie ? tint(cur, 0.65) : curtain ? tint(cur, 0.9 + ((a + 1) % 2) * 0.1) : tint(warm, 0.86 + (y - y0) * 0.006), !curtain);
      } else P(f, a, y, -1, (a - y + 200) % 11 < 2 && y > y0 + 6 ? 0x4a6488 : (a - y + 200) % 11 === 2 && y > y0 + 6 ? 0x34496a : COL.glass);
    }
    for (let a = a0 - 1; a <= a0 + WW; a++) { P(f, a, y0 - 1, 0, trim); P(f, a, y0 - 1, 1, trim); P(f, a, y0 - 1, 2, tint(trim, 0.95)); P(f, a, y0 - 2, 1, tint(trim, 0.8)); }   // davanzale
    for (let a = a0 - 2; a <= a0 + WW + 1; a++) { P(f, a, y0 + WH, 1, trim); P(f, a, y0 + WH + 1, 1, tint(trim, 0.9)); }                                       // architrave
    for (let a = a0 + 6; a < a0 + 10; a++) for (let y = y0 + WH - 1; y < y0 + WH + 3; y++) P(f, a, y, 2, tint(trim, 0.97));                                   // chiave di volta
    if (o.shutter && front !== false) for (const sa of [a0 - 8, a0 + WW]) for (let a = sa; a < sa + 8; a++) for (let y = y0; y < y0 + WH; y++) {
      const frame = a === sa || a === sa + 7 || y === y0 || y === y0 + WH - 1;
      P(f, a, y, 1, frame ? tint(o.shutter, 0.72) : (y - y0) % 3 === 0 ? tint(o.shutter, 0.62) : (y - y0) % 3 === 1 ? o.shutter : tint(o.shutter, 0.86));
    }
    if (o.flowers && rnd() < 0.55) {                                                // fioriera di legno con fiori e foglie
      for (let a = a0; a < a0 + WW; a++) for (let y = y0 - 7; y < y0 - 3; y++) for (let d = 1; d <= 3; d++) P(f, a, y, d, y === y0 - 4 ? tint(COL.wood, 1.1) : (y === y0 - 6 ? tint(COL.wood, 0.8) : COL.wood));
      for (let a = a0; a < a0 + WW; a += 2) { if (rnd() > 0.8) continue; const d = 2 + (rnd() < 0.5 ? 1 : 0), hgt = 1 + Math.floor(rnd() * 3), leaf = rnd() < 0.5 ? 0x3f8a35 : 0x5aa040;
        for (let y = y0 - 3; y < y0 - 3 + hgt; y++) P(f, a, y, d, leaf);
        if (rnd() < 0.6) { const fc = FLOWERS[Math.floor(rnd() * 5)]; for (const [da, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) P(f, a + da, y0 - 3 + hgt + dy, d, dy ? fc : tint(fc, 0.85)); }
        else P(f, a + 1, y0 - 3, d, leaf); }
    }
  }
  faces.forEach((f, fi) => {
    const front = !!f.front;
    for (let fl = 0; fl < o.floors; fl++) {
      const y0 = fl * FH + 14;
      for (let a0 = 12; a0 + 16 <= f.L - 10; a0 += 32) {
        if (fl === 0 && front && (o.shop || (doorA !== undefined && Math.abs(a0 - doorA) < 24))) continue;
        if (fl === 0 && fi === 1 && backDoorA !== undefined && Math.abs(a0 - backDoorA) < 24) continue;
        windowAt(f, a0, y0, front || fi === 1);
      }
      if (front && fl > 0 && o.balcony) {                                               // balcone con mensole e ringhiera a sbarre
        const b0 = Math.floor(f.L / 2) - 24, by = fl * FH + 4;
        for (let a = b0; a < b0 + 48; a++) for (let d = 1; d <= 10; d++) for (let y = by - 2; y <= by; y++) P(f, a, y, d, tint(0x9a958c, y === by ? 1.05 : d === 10 ? 0.85 : 0.95));
        for (const a of [b0 + 3, b0 + 44]) for (let d = 1; d < 6; d++) for (let y = by - 3 - (5 - d); y < by - 2; y++) P(f, a, y, d, tint(0x9a958c, 0.82));
        for (let a = b0; a < b0 + 48; a++) { P(f, a, by + 14, 10, COL.dark); P(f, a, by + 2, 10, 0x3a3d44); if (a % 3 === 0) for (let y = by + 1; y < by + 14; y++) P(f, a, y, 10, 0x3a3d44); }
        for (let d = 1; d < 10; d++) for (const a of [b0, b0 + 47]) { P(f, a, by + 14, d, COL.dark); P(f, a, by + 2, d, 0x3a3d44); if (d % 3 === 0) for (let y = by + 1; y < by + 14; y++) P(f, a, y, d, 0x3a3d44); }
      }
    }
  });
  const door = (f, a0, lit, col, canopy) => {
    for (let a = a0; a < a0 + 20; a++) for (let y = 1; y < 41; y++) X(f, a, y, 0);
    for (let a = a0; a < a0 + 20; a++) for (let y = 1; y < 41; y++) {
      const la = a - a0, leafA = la < 10 ? la : la - 10;
      if (y > 33) { P(f, a, y, -1, la % 5 === 0 || y === 34 ? trim : (lit ? tint(COL.warm, 0.95) : COL.glass), lit && la % 5 !== 0 && y !== 34); continue; }   // sopraluce
      const panel = ((y > 3 && y < 15) || (y > 17 && y < 31)) && leafA > 1 && leafA < 8;
      const rim = panel && (y === 4 || y === 14 || y === 18 || y === 30 || leafA === 2 || leafA === 7);
      P(f, a, y, -1, la === 9 || la === 10 ? tint(col, 0.6) : rim ? tint(col, 0.8) : panel ? tint(col, 1.15) : col);
    }
    P(f, a0 + 8, 18, 0, 0xc9a24a); P(f, a0 + 11, 18, 0, 0xc9a24a); P(f, a0 + 8, 17, 0, 0x9a7a30); P(f, a0 + 11, 17, 0, 0x9a7a30);
    for (let y = 0; y < 42; y++) for (const a of [a0 - 2, a0 - 1, a0 + 20, a0 + 21]) P(f, a, y, 0, trim);
    for (let a = a0 - 3; a < a0 + 23; a++) { P(f, a, 41, 0, trim); P(f, a, 42, 1, trim); P(f, a, 43, 1, tint(trim, 0.88)); if (canopy) for (let d = 1; d <= 9; d++) { P(f, a, 45, d, canopy); P(f, a, 44, d, tint(canopy, 0.8)); } }
    if (canopy) for (let a = a0 - 3; a < a0 + 23; a++) { P(f, a, 43, 9, canopy); if (a % 4 < 2) P(f, a, 42, 9, canopy); }
    for (let a = a0 - 3; a < a0 + 23; a++) for (let d = 1; d <= 4; d++) P(f, a, 0, d, tint(COL.concrete, d === 4 ? 0.85 : 1));           // gradino
    for (let y = 28; y < 33; y++) P(f, a0 + 25, y, 1, COL.dark); P(f, a0 + 25, 30, 2, COL.warm, true); P(f, a0 + 25, 29, 2, COL.warm, true);   // lampada a muro
    for (let a = a0 + 24; a < a0 + 28; a++) for (let y = 36; y < 39; y++) P(f, a, y, 1, a === a0 + 25 && y === 37 ? 0xffffff : 0x2453b0);   // numero civico
  };
  const fr = faces[0];
  if (doorA !== undefined) door(fr, doorA, o.doorLit, o.door ?? COL.wood2, o.canopy ?? 0x3b3e46);
  if (backDoorA !== undefined) door(faces[1], backDoorA, false, 0x5a5d64, null);                // porta di servizio sul retro
  if (o.shop) {
    const sl = o.shopLight ?? COL.warm;
    for (let a = 6; a < W - 6; a++) for (let y = 4; y < 38; y++) { X(fr, a, y, 0); const post = (a - 6) % 18 < 2, low = y < 8;
      P(fr, a, y, -1, post || low ? (low ? tint(COL.wood, 0.85) : COL.wood) : tint(sl, 0.84 + (y % 10) * 0.016), !(post || low)); }
    for (let a = 4; a < W - 4; a++) { for (const y of [2, 3, 38, 39]) P(fr, a, y, 0, COL.wood); for (let y = 39; y < 45; y++) P(fr, a, y, 1, y === 39 || y === 44 ? tint(COL.wood, 0.8) : 0x2b2522); }
    for (let s = 0; s < 14; s++) for (let a = 2; a < W - 2; a++) P(fr, a, 47 - s, s + 1, ((a >> 3) & 1) ? 0xf7f4ee : (s % 4 === 3 ? tint(o.shop, 0.85) : o.shop));
    for (let a = 2; a < W - 2; a++) { P(fr, a, 33, 14, ((a >> 3) & 1) ? 0xf7f4ee : o.shop); if (a % 4 < 2) P(fr, a, 32, 14, ((a >> 3) & 1) ? 0xf7f4ee : o.shop); }
  }
  if (o.cross) {                                                                               // croce rossa luminosa (ospedale)
    const cx = Math.floor(W / 2), cy = H - 20;
    for (let a = cx - 13; a < cx + 13; a++) for (let y = cy - 13; y < cy + 13; y++) P(fr, a, y, 1, 0xf4f6f8);
    for (let a = cx - 11; a < cx + 11; a++) for (let y = cy - 4; y < cy + 4; y++) P(fr, a, y, 2, 0xe8302a, true);
    for (let a = cx - 4; a < cx + 4; a++) for (let y = cy - 11; y < cy + 11; y++) P(fr, a, y, 2, 0xe8302a, true);
  }
  faces.forEach(f => { for (let a = -4; a <= f.L + 3; a++) {                                  // cornicione con dentelli
    P(f, a, H, 1, trim); P(f, a, H + 1, 1, tint(trim, 0.9)); if (a % 4 < 2) P(f, a, H + 1, 2, tint(trim, 0.82));
    P(f, a, H + 2, 2, trim); P(f, a, H + 3, 3, trim); P(f, a, H + 4, 3, tint(trim, 0.88)); P(f, a, H + 5, 4, tint(trim, 0.8)); } });
  const half = Math.floor(D / 2) + 4;
  if (o.flatRoof) {
    for (let x = -2; x <= W + 1; x++) for (let z = -2; z <= D + 1; z++) { const edge = x < 0 || x > W - 1 || z < 0 || z > D - 1;
      v.set(x, R0, z, edge ? tint(trim, 0.9) : (x % 16 === 0 || z % 16 === 0) ? 0x6a6d76 : tint(0x7a7d86, 0.94 + hash(x >> 2, 3, z >> 2) * 0.08));
      if (edge) for (let y = R0 + 1; y < R0 + 4; y++) v.set(x, y, z, tint(trim, y === R0 + 3 ? 1 : 0.9)); }
    for (let x = W - 32; x < W - 12; x++) for (let z = 12; z < 28; z++) for (let y = R0 + 1; y < R0 + 13; y++) {     // unità di condizionamento
      const outer = x === W - 32 || x === W - 13 || z === 12 || z === 27 || y === R0 + 12; if (!outer) continue;
      v.set(x, y, z, z === 27 && y > R0 + 3 && y < R0 + 10 && x > W - 30 && x < W - 15 ? ((x + y) % 2 ? 0x3a3d44 : 0x6d7078) : 0x9aa0aa);
    }
    for (const [px, pz] of [[12, 12], [20, D - 18]]) for (let y = R0 + 1; y < R0 + 12; y++) { v.set(px, y, pz, 0x8d929c); v.set(px + 1, y, pz, 0x8d929c); v.set(px, y, pz + 1, 0x8d929c); v.set(px + 1, y, pz + 1, 0x8d929c); }
  } else {
    for (let k = 0; k <= half; k++) {
      const z0 = k - 4, z1 = D + 3 - k, y = R0 + k; if (z1 < z0) break;
      const band = Math.floor(k / 3);
      for (let x = -6; x <= W + 5; x++) for (const z of z0 === z1 ? [z0] : [z0, z1]) {
        const tile = Math.floor((x + (band & 1) * 2) / 4);
        v.set(x, y, z, k === half || z1 - z0 < 2 ? tint(o.roof, 0.7) : tint(o.roof, (k % 3 === 2 ? 0.76 : 1) * (0.88 + hash(tile, band, z > D / 2 ? 1 : 0) * 0.2)));
      }
      for (const x of [-1, W]) for (let z = z0 + 1; z < z1; z++) v.set(x, y, z, k < 3 ? trim : tint(o.gable ?? o.wall, 0.95));
    }
    for (let x = -6; x <= W + 5; x++) for (const z of [-5, D + 4]) v.set(x, R0 - 1, z, 0x5a5d64);       // grondaie
    const cx0 = W - 28, cz0 = 16;                                                               // comignolo di mattoni
    for (let y = R0 + 6; y < R0 + half + 12; y++) for (let x = cx0; x < cx0 + 10; x++) for (let z = cz0; z < cz0 + 10; z++) {
      if (!(x === cx0 || x === cx0 + 9 || z === cz0 || z === cz0 + 9)) continue;
      const row = y >> 1; v.set(x, y, z, y % 2 === 1 ? 0x9a8f84 : tint(0x8a5a4a, 0.85 + hash((x + z + (row & 1) * 2) >> 2, row, 1) * 0.25));
    }
    for (let x = cx0 - 1; x < cx0 + 11; x++) for (let z = cz0 - 1; z < cz0 + 11; z++) { v.set(x, R0 + half + 12, z, 0x5a5a5a); v.set(x, R0 + half + 13, z, 0x4a4a4a); }
    for (const [px, pz] of [[cx0 + 2, cz0 + 3], [cx0 + 6, cz0 + 4]]) for (let y = R0 + half + 14; y < R0 + half + 17; y++) for (let x = px; x < px + 2; x++) for (let z = pz; z < pz + 2; z++) v.set(x, y, z, 0xa0604a);
  }
  for (let y = 0; y < H + 6; y++) for (let x = -3; x < -1; x++) for (let z = D; z < D + 2; z++) v.set(x, y, z, y % 16 === 0 ? 0x8a8d96 : 0x6a6d76);   // pluviale
  const flat = !!o.flatRoof;
  const inside = (x, y, z) => (x > 0 && x < W - 1 && z > 0 && z < D - 1 && y >= 0 && y < R0 + 1) || (!flat && y >= R0 && x > -6 && x < W + 5 && z > (y - R0) - 4 && z < D + 3 - (y - R0) && y < R0 + half);
  return { v, inside, W, D, H, height: (R0 + (flat ? 13 : half + 17)) / 16 };
}

/* ---------- persone (cubetti da 3,125 cm): corpo con testa, un braccio e una gamba (usati due volte) ----------
   Stesse misure in metri della versione precedente: il rig di Godot non cambia. */
export function person(o) {
  const skin = o.skin ?? 0xeab894, hair = o.hair ?? 0x2e221b, shirt = o.shirt, pants = o.pants, body = new Vox();
  const sh = (x, y, z) => { const side = x < 4 || x > 19, top = y > 15 && (x < 6 || x > 17); return side ? tint(shirt, 0.88) : top ? tint(shirt, 0.93) : shirt; };
  for (let x = 2; x < 22; x++) for (let y = 0; y < 20; y++) for (let z = 0; z < 12; z++) body.set(x, y, z, y < 2 ? 0x2b2522 : sh(x, y, z));   // busto + cintura
  for (let x = 10; x < 14; x++) for (let y = 0; y < 2; y++) body.set(x, y, 12, 0xc9a24a);                                                  // fibbia
  for (let x = 9; x < 15; x++) for (let y = 16; y < 20; y++) if (Math.abs(x - 11.5) < (y - 14) * 0.9) body.set(x, y, 11, skin);              // scollo
  for (let x = 6; x < 18; x++) body.set(x, 19, 12, tint(shirt, 0.8));                                                                       // colletto
  if (!o.jacket) for (const y of [5, 9, 13]) body.set(12, y, 12, tint(shirt, 0.7));                                                         // bottoni
  if (o.jacket) for (let y = 2; y < 20; y++) for (let x = 2; x < 22; x++) if (x < 10 || x > 13) { body.set(x, y, 12, y > 13 && (x === 9 || x === 14) ? tint(o.jacket, 0.75) : o.jacket); if (x < 4 || x > 19) for (let z = 0; z < 12; z++) body.set(x, y, z, tint(o.jacket, 0.9)); }
  if (o.backpack) {
    for (let x = 4; x < 20; x++) for (let y = 4; y < 18; y++) for (let z = -6; z < 0; z++) body.set(x, y, z, z === -6 || y === 4 ? tint(o.backpack, 0.8) : o.backpack);
    for (let x = 7; x < 17; x++) for (let y = 6; y < 11; y++) body.set(x, y, -7, tint(o.backpack, 0.88));                                  // tasca
    for (const x of [6, 7, 16, 17]) { for (let z = -1; z < 13; z++) body.set(x, 19, z, tint(o.backpack, 0.7)); for (let y = 8; y < 19; y++) body.set(x, y, 12, tint(o.backpack, 0.7)); }   // spallacci
  }
  for (let x = 8; x < 16; x++) for (let z = 2; z < 10; z++) { body.set(x, 20, z, tint(skin, 0.9)); body.set(x, 21, z, tint(skin, 0.92)); }   // collo
  for (let x = 4; x < 20; x++) for (let y = 22; y < 40; y++) for (let z = -2; z < 14; z++) body.set(x, y, z, skin);                          // testa
  for (let x = 4; x < 20; x++) for (let z = -2; z < 14; z++) for (let y = 38; y < 42; y++) body.set(x, y, z, y === 41 ? tint(hair, 0.85) : tint(hair, 0.9 + hash(x >> 1, y, z >> 1) * 0.2));   // capelli
  for (let x = 4; x < 20; x++) for (let y = 26; y < 38; y++) body.set(x, y, -3, tint(hair, 0.9 + hash(x >> 1, y >> 1, 3) * 0.2));
  for (let y = 28; y < 38; y++) for (let z = -2; z < 8; z++) { body.set(3, y, z, hair); body.set(20, y, z, hair); }
  for (let x = 4; x < 20; x++) if (hash(x, 9, 9) < 0.6) body.set(x, 37, 14, hair);                                                         // frangia
  for (const ex of [2, 21]) for (let y = 30; y < 34; y++) for (let z = 4; z < 8; z++) body.set(ex, y, z, tint(skin, 0.92));                // orecchie
  if (o.long) for (let x = 3; x < 21; x++) for (let y = 16; y < 28; y++) body.set(x, y, -3, tint(hair, 0.9 + hash(x >> 1, y >> 1, 4) * 0.2));
  // viso: occhi con pupilla, sopracciglia, naso, bocca, guance
  for (const ex of [6, 14]) { for (let y = 30; y < 33; y++) for (let x = ex; x < ex + 4; x++) body.set(x, y, 14, 0xffffff);
    const px = ex === 6 ? ex + 2 : ex; for (let y = 30; y < 33; y++) { body.set(px, y, 14, 0x2a2a2a); body.set(px + 1, y, 14, 0x1b1c20); } body.set(px + (ex === 6 ? 1 : 0), 32, 14, 0xffffff);
    for (let x = ex - 1; x < ex + 5; x++) body.set(x, 34 + (x === ex - 1 || x === ex + 4 ? 0 : 1), 14, tint(hair, 0.9)); }
  for (let y = 26; y < 30; y++) { body.set(11, y, 14, tint(skin, 0.9)); body.set(12, y, 14, tint(skin, 0.9)); } body.set(11, 26, 15, tint(skin, 0.85)); body.set(12, 26, 15, tint(skin, 0.85));
  for (const cx of [5, 17]) for (let x = cx; x < cx + 2; x++) body.set(x, 27, 14, tint(0xe89a8a, 0.95));
  if (!o.beard) { for (let x = 9; x < 15; x++) body.set(x, 24, 14, 0xa0524a); body.set(8, 25, 14, tint(skin, 0.85)); body.set(15, 25, 14, tint(skin, 0.85)); }
  if (o.beard) for (let x = 4; x < 20; x++) for (let y = 22; y < 28; y++) if (!(y > 23 && y < 26 && x > 8 && x < 15) && (y < 26 || x < 8 || x > 15)) body.set(x, y, 14, tint(o.beard, 0.9 + hash(x >> 1, y >> 1, 5) * 0.2));
  if (o.beard) for (let x = 9; x < 15; x++) body.set(x, 24, 14, 0x7a3a34);
  if (o.cap) { for (let x = 3; x < 21; x++) for (let z = -4; z < 14; z++) for (let y = 42; y < 44; y++) body.set(x, y, z, y === 43 ? tint(o.cap, 0.9) : o.cap);
    for (let x = 4; x < 20; x++) for (let z = 14; z < 20; z++) body.set(x, 40, z, tint(o.cap, 0.85)); body.set(11, 44, 5, tint(o.cap, 0.7)); body.set(12, 44, 5, tint(o.cap, 0.7)); }
  if (o.hood) { for (let x = 2; x < 22; x++) for (let z = -4; z < 14; z++) for (let y = 42; y < 44; y++) body.set(x, y, z, o.hood);
    for (let y = 22; y < 44; y++) for (let z = -4; z < 12; z++) { body.set(2, y, z, tint(o.hood, 0.9)); body.set(21, y, z, tint(o.hood, 0.9)); }
    for (let x = 2; x < 22; x++) for (let y = 22; y < 44; y++) body.set(x, y, -4, tint(o.hood, 0.85)); for (let x = 2; x < 22; x++) body.set(x, 41, 14, tint(o.hood, 0.75)); }
  if (o.badge) { for (let x = 15; x < 18; x++) for (let y = 12; y < 15; y++) body.set(x, y, 12, x === 16 && y === 13 ? 0xfff0a0 : 0xd8b03a);   // distintivo sul petto
    if (o.cap) for (let x = 10; x < 14; x++) for (let y = 42; y < 44; y++) body.set(x, y, 14, 0xd8b03a); }
  const arm = new Vox();                                                                     // braccio (perno alla spalla)
  for (let x = 0; x < 2; x++) for (let y = -2; y < 20; y++) for (let z = 2; z < 10; z++) {
    const sleeve = o.jacket ?? shirt, c = y < 0 ? tint(skin, 0.95) : y < 8 ? skin : y === 8 ? tint(sleeve, 0.78) : tint(sleeve, z < 4 ? 0.9 : 1);
    arm.set(x, y, z, o.jacket && y >= 0 && y < 8 ? tint(o.jacket, 0.95) : c);
  }
  if (o.jacket) for (let x = 0; x < 2; x++) for (let z = 2; z < 10; z++) { arm.set(x, -1, z, skin); arm.set(x, -2, z, tint(skin, 0.95)); }
  for (let y = -2; y < 1; y++) arm.set(2, y, 8, tint(skin, 0.9));                             // pollice
  const leg = new Vox(), shoe = o.shoes ?? 0xf4f4f6;
  for (let x = 0; x < 8; x++) for (let y = -24; y < 0; y++) for (let z = 0; z < 8; z++) leg.set(x, y, z, y > -4 ? tint(pants, 0.9) : y < -21 ? tint(pants, 0.85) : (x === 0 || x === 7) && y > -18 ? tint(pants, 0.92) : pants);
  for (let x = 0; x < 8; x++) for (let z = -2; z < 11; z++) for (let y = -28; y < -24; y++) leg.set(x, y, z, y === -28 ? tint(shoe, 0.6) : z > 8 && y === -25 ? tint(shoe, 0.9) : shoe);
  for (let x = 2; x < 6; x++) leg.set(x, -25, 6, tint(shoe, 0.7));                            // lacci
  return { body, leg, arm };
}

/* ---------- veicoli (cubetti da 3,125 cm), muso verso +x, ruote a parte ---------- */
export function car(bodyC, o = {}) {                                                            // auto in stile "arcade": forme pulite, colori pieni, pochi dettagli grandi
  const v = new Vox(), L = o.L ?? (o.suv ? 148 : 136), W = o.W ?? (o.suv ? 60 : 56), R = o.suv ? 12 : 11, glass = 0x1c2236, shine = 0x4a5a80;
  const sill = o.suv ? 10 : 7, hood = o.sport ? 23 : o.suv ? 36 : 28, roof = o.sport ? 39 : o.suv ? 58 : 47;
  const wx = [Math.round(L * 0.18), Math.round(L * 0.8)];
  const t0 = L * (o.suv ? 0.05 : o.sport ? 0.12 : 0.17), t1 = L * (o.suv ? 0.12 : o.sport ? 0.36 : 0.32), t2 = L * (o.sport ? 0.5 : o.suv ? 0.6 : 0.56), t3 = L * (o.sport ? 0.72 : o.suv ? 0.68 : 0.7);
  const dark = tint(bodyC, 0.55), bump = 0x2a2b33;
  const beltAt = x => { let h = x > t3 ? hood - Math.round(((x - t3) / (L - t3)) * (o.sport ? 6 : 3)) : hood + (o.sport ? 0 : 1); if (x < t0) h = hood + (o.sport ? 3 : 0);
    const nose = L - 1 - x, tail = x; if (nose < 5) h -= 5 - nose; if (tail < 3) h -= 3 - tail; return h; };
  const roofAt = x => x < t0 || x > t3 ? 0 : x < t1 ? beltAt(x) + Math.round((roof - beltAt(x)) * (x - t0) / (t1 - t0)) : x <= t2 ? roof : roof - Math.round((roof - beltAt(x)) * (x - t2) / (t3 - t2));
  const inPlan = (x, z) => { const cx = Math.min(x, L - 1 - x), cz = Math.min(z, W - 1 - z); return !(cx < 5 && cz < 5 && cx + cz < 6); };
  const arch = (x, y) => wx.some(c => Math.hypot(x - c, y - R) < R + 2.5);
  const panel = x => o.police && (x < t0 + 2 || x > t3 - 2) ? 0x1e2028 : bodyC;               // polizia: cofano e baule neri, fianchi bianchi
  for (let x = 0; x < L; x++) {
    const bt = beltAt(x), rt = roofAt(x);
    for (let z = 0; z < W; z++) { if (!inPlan(x, z)) continue;
      for (let y = sill; y < bt; y++) {
        if (arch(x, y) && y < bt - 4) continue;
        let c = panel(x);
        if (y < sill + 3) c = bump;                                                              // fascia bassa scura
        if (o.police && (z === 0 || z === W - 1) && y > sill + 6 && y < sill + 10) c = 0x2a5ad8;  // striscia blu
        if (o.taxi && (z === 0 || z === W - 1) && y > sill + 7 && y < sill + 11) c = ((x >> 2) + (y > sill + 8 ? 1 : 0)) % 2 ? 0x1e2028 : 0xfff3c0;   // scacchi
        v.set(x, y, z, c);
      }
      if (rt) for (let y = bt; y < rt; y++) {                                                    // abitacolo: un blocco di vetro scuro con tetto colorato
        const k = Math.floor((y - bt) / 5), z0 = 3 + k, z1 = W - 4 - k; if (z < z0 || z > z1) continue;
        const top = y >= roof - 2 && x >= t1 - 1 && x <= t2 + 1;
        const pillar = (x >= t2 - 1 && x <= t2 + 2) && (z === z0 || z === z1);
        const streak = (x - y * 0.7 + 400) % 22 < 3;                                            // un riflesso obliquo sui vetri
        v.set(x, y, z, top || pillar ? (o.police ? 0xf4f4f6 : bodyC) : streak ? shine : glass);
      }
    }
  }
  const mid = W / 2;
  for (let z = 1; z < W - 1; z++) for (let y = sill; y < sill + 6; y++) { v.set(L - 1, y, z, bump); v.set(0, y, z, bump); }           // paraurti
  for (const zs of [3, W - 13]) for (let z = zs; z < zs + 10; z++) for (let y = beltAt(L - 3) - 8; y < beltAt(L - 3) - 3; y++) v.set(L - 1, y, z, 0xfff4c8, true);   // fari
  for (const zs of [3, W - 13]) for (let z = zs; z < zs + 10; z++) for (let y = beltAt(2) - 8; y < beltAt(2) - 3; y++) v.set(0, y, z, 0xd8141a, true);        // fanali
  for (let z = mid - 6; z < mid + 6; z++) for (let y = sill + 1; y < sill + 5; y++) { v.set(L, y, z, 0xf4f4f0); v.set(-1, y, z, 0xf4f4f0); }                  // targhe
  for (const [z0, z1] of [[-3, 0], [W, W + 3]]) for (let z = z0; z < z1; z++) for (let y = hood + 1; y < hood + 4; y++) for (let x = Math.floor(t3) - 3; x < Math.floor(t3); x++) v.set(x, y, z, dark);   // specchietti
  if (o.taxi) for (let x = Math.round((t1 + t2) / 2) - 7; x < Math.round((t1 + t2) / 2) + 7; x++) for (let z = mid - 9; z < mid + 9; z++) for (let y = roof; y < roof + 6; y++) v.set(x, y, z, y === roof ? 0x1e2028 : 0xffe14a, y > roof);
  if (o.police) for (let x = Math.round((t1 + t2) / 2) - 5; x < Math.round((t1 + t2) / 2) + 5; x++) for (let z = 6; z < W - 6; z++) for (let y = roof; y < roof + 5; y++) v.set(x, y, z, y === roof ? 0x1e2028 : z < mid - 1 ? 0xff2a2a : z > mid ? 0x2a6aff : 0xf4f4f6, y > roof);
  if (o.sport) { for (const z of [8, W - 9]) for (let y = beltAt(3); y < beltAt(3) + 6; y++) v.set(4, y, z, 0x1e2028); for (let x = 0; x < 10; x++) for (let z = 3; z < W - 3; z++) for (let y = beltAt(3) + 6; y < beltAt(3) + 8; y++) v.set(x, y, z, x < 2 ? 0x1e2028 : bodyC);
    for (let x = Math.round(L * 0.78); x < Math.round(L * 0.9); x++) for (let z = mid - 2; z < mid + 2; z++) v.set(x, beltAt(x), z, 0x1e2028); }                          // presa d'aria
  if (o.suv) { for (const z of [6, W - 7]) for (let x = Math.round(t1); x < Math.round(t2); x++) for (let y = roof; y < roof + 3; y++) v.set(x, y, z, 0x3a3d48);
    for (let dx = -10; dx <= 10; dx++) for (let dy = -10; dy <= 10; dy++) { const d = Math.hypot(dx, dy); if (d > 10) continue; for (let x = -5; x < 0; x++) v.set(x, Math.round(hood * 0.55) + dy, mid + dx, d < 4 ? 0x9aa0aa : 0x1e2028); } }
  return { v, L, W, wheelX: wx, R, roofY: (roof + (o.police || o.taxi ? 5 : 0)) / 32 };
}
/* furgone, pickup, fuoristrada (e furgone della polizia): forme squadrate, muso verso +x, ruote grandi */
export function truck(bodyC, o = {}) {
  const type = o.type, v = new Vox(), glass = 0x1c2236, shine = 0x4a5a80, bump = 0x2a2b33, dark = 0x1e2028;
  const L = type === 'van' ? 172 : type === 'pickup' ? 162 : 134, W = type === 'jeep' ? 60 : 64, R = 12, sill = type === 'jeep' ? 12 : 9;
  const wx = [Math.round(L * (type === 'van' ? 0.2 : 0.18)), Math.round(L * 0.8)];
  const arch = (x, y) => wx.some(c => Math.hypot(x - c, y - R) < R + 3);
  const inPlan = (x, z) => { const cx = Math.min(x, L - 1 - x), cz = Math.min(z, W - 1 - z); return !(cx < 4 && cz < 4 && cx + cz < 5); };
  let roofTop = 0;
  // profilo: per ogni x l'altezza della carrozzeria piena e (se c'è) dell'abitacolo di vetro col tetto
  const prof = x => {
    if (type === 'van') { const nose = L - 1 - x; if (nose < 20) return { belt: 36 - Math.max(0, 4 - nose), top: 0 };
      if (nose < 40) return { belt: 44, top: 44 + Math.round((80 - 44) * (nose - 20) / 20), shield: true }; return { belt: 80, top: 0, box: true }; }
    if (type === 'pickup') { const f = x / L; if (f > 0.68) return { belt: 40 - Math.max(0, 4 - (L - 1 - x)), top: 0 };
      if (f > 0.4) return { belt: 40, top: f > 0.6 ? 40 + Math.round((66 - 40) * (0.68 - f) / 0.08) : 66 }; return { belt: 40, top: 0, bed: true }; }
    const f = x / L; return { belt: 38, top: 0, open: f > 0.16 && f < 0.6 };   // fuoristrada: tutto aperto sopra
  };
  for (let x = 0; x < L; x++) { const P = prof(x);
    for (let z = 0; z < W; z++) { if (!inPlan(x, z)) continue;
      const edge = z < 3 || z > W - 4 || x < 3;
      for (let y = sill; y < P.belt; y++) {
        if (arch(x, y) && y < sill + 2 * R) continue;
        if ((P.bed || P.open) && !edge && y > sill + 9 && !(P.open && x > L * 0.58)) continue;   // cassone / abitacolo aperto
        let c = bodyC;
        if (y < sill + 3) c = bump;
        if (o.police) c = y > 52 ? 0xf4f4f6 : (y > 40 && y < 45 ? 0xf4f4f6 : dark);            // furgone polizia: nero con fascia e tetto bianchi
        if (P.box && (z === 0 || z === W - 1) && x > L - 62 && y > 50 && y < 72) c = (x - y + 400) % 22 < 3 ? shine : glass;   // finestrini della cabina
        if (P.box && (z === 0 || z === W - 1) && Math.abs(x - L * 0.45) < 1) c = tint(c, 0.7);                                 // porta scorrevole
        if (type === 'jeep' && y > P.belt - 3) c = tint(bodyC, 0.85);
        v.set(x, y, z, c);
      }
      if (P.top) for (let y = P.belt; y < P.top; y++) { const k = Math.floor((y - P.belt) / 6), z0 = 2 + k, z1 = W - 3 - k; if (z < z0 || z > z1) continue;
        const roof = y >= P.top - 2; v.set(x, y, z, roof ? (o.police ? 0xf4f4f6 : bodyC) : (x - y + 400) % 22 < 3 ? shine : glass); }
      roofTop = Math.max(roofTop, P.top, P.belt);
    }
  }
  if (type === 'van') for (let x = 6; x < L - 40; x++) for (let z = 2; z < W - 2; z++) v.set(x, 80, z, o.police ? 0xf4f4f6 : tint(bodyC, 0.92));   // tetto
  if (type === 'pickup') for (let x = 3; x < Math.round(L * 0.4); x++) for (let z = 3; z < W - 3; z++) v.set(x, sill + 9, z, 0x3a3d48);                // fondo del cassone
  if (type === 'jeep') {
    const ws = Math.round(L * 0.6);
    for (let z = 2; z < W - 2; z++) for (let y = 38; y < 60; y++) v.set(ws, y, z, z < 4 || z > W - 5 || y > 57 ? dark : (z - y + 400) % 16 < 2 ? shine : glass);   // parabrezza col telaio
    const rb = Math.round(L * 0.3);
    for (const z of [3, 4, W - 5, W - 4]) for (let y = 38; y < 66; y++) for (let x = rb; x < rb + 2; x++) v.set(x, y, z, dark);                          // roll-bar
    for (let z = 3; z < W - 3; z++) for (let y = 64; y < 66; y++) for (let x = rb; x < rb + 2; x++) v.set(x, y, z, dark);
    for (const [sx, sw] of [[Math.round(L * 0.44), 14], [Math.round(L * 0.22), 12]]) for (let x = sx; x < sx + sw; x++) for (let z = 6; z < W - 6; z++) { if (Math.abs(z - W / 2) < 2 && sw === 14) continue;
      for (let y = sill + 9; y < sill + 16; y++) v.set(x, y, z, 0x3a2a24); if (x < sx + 3) for (let y = sill + 16; y < sill + 30; y++) v.set(x, y, z, 0x4a3630); }   // sedili
    for (let dx = -12; dx <= 12; dx++) for (let dy = -12; dy <= 12; dy++) { const d = Math.hypot(dx, dy); if (d > 12) continue; for (let x = -6; x < 0; x++) v.set(x, 30 + dy, W / 2 + dx, d < 4 ? 0x9aa0aa : 0x18191e); }   // ruota di scorta
    for (let z = 10; z < W - 10; z++) for (let y = 22; y < 34; y++) if (z % 4 !== 0) v.set(L - 1, y, z, 0x1e2028);                                           // griglia
    for (const z of [0, W - 1]) for (let x = 0; x < L; x++) for (let y = sill; y < sill + 4; y++) if (arch(x, y + 6)) v.set(x, y + 2 * R - 2, z, dark);
  }
  const mid = W / 2, fb = type === 'van' ? 30 : 32;
  for (let z = 1; z < W - 1; z++) for (let y = sill; y < sill + 6; y++) { v.set(L - 1, y, z, bump); v.set(0, y, z, bump); }                     // paraurti
  for (const zs of [3, W - 13]) for (let z = zs; z < zs + 10; z++) for (let y = fb - 6; y < fb - 1; y++) v.set(L - 1, y, z, 0xfff4c8, true);       // fari
  for (const zs of [2, W - 6]) for (let z = zs; z < zs + 4; z++) for (let y = 22; y < 34; y++) v.set(0, y, z, 0xd8141a, true);                   // fanali
  for (let z = mid - 6; z < mid + 6; z++) for (let y = sill + 1; y < sill + 5; y++) { v.set(L, y, z, 0xf4f4f0); v.set(-1, y, z, 0xf4f4f0); }      // targhe
  let top = roofTop;
  if (o.police) { const cx = type === 'van' ? L - 50 : Math.round(L * 0.55), y0 = type === 'van' ? 81 : 66;
    for (let x = cx - 5; x < cx + 5; x++) for (let z = 6; z < W - 6; z++) for (let y = y0; y < y0 + 5; y++) v.set(x, y, z, y === y0 ? 0x1e2028 : z < mid - 1 ? 0xff2a2a : z > mid ? 0x2a6aff : 0xf4f4f6, y > y0);
    top = y0 + 5;
    for (const z of [0, W - 1]) for (let x = Math.round(L * 0.3); x < Math.round(L * 0.62); x++) for (let y = 56; y < 60; y++) if ((x >> 1) % 2) v.set(x, y, z, 0x2a5ad8); }   // striscia blu
  return { v, L, W, wheelX: wx, R, roofY: top / 32 };
}

/* idrovolante: fusoliera, ala alta, due galleggianti, elica sul muso (muso verso +x, cubetti da 6,25 cm) */
export function seaplane(col = 0xf4f4f0, trim = 0xe8302a) {
  const v = new Vox(), L = 120, glass = 0x1c2236;
  for (let x = 0; x < L; x++) { const f = x / L, r = f < 0.2 ? 3 + f * 30 : f > 0.85 ? 9 - (f - 0.85) * 40 : 9, h = f < 0.2 ? 4 + f * 40 : 12;
    for (let z = -Math.ceil(r); z <= Math.ceil(r); z++) for (let y = 0; y < h; y++) { if (Math.abs(z) > r) continue;
      let c = y === 5 || y === 6 ? trim : col;
      if (f > 0.55 && f < 0.78 && y > 7 && y < 11 && Math.abs(z) > r - 1.5) c = glass;                       // finestrini
      if (f > 0.76 && f < 0.82 && y > 6) c = glass;                                                         // parabrezza
      v.set(x, 26 + y + Math.round((f < 0.2 ? (0.2 - f) * 30 : 0)), z, c); } }
  for (let x = 2; x < 16; x++) for (let y = 38; y < 56 - Math.round(x * 0.4); y++) v.set(x, y, 0, x > 12 ? trim : col);    // deriva
  for (let x = 0; x < 14; x++) for (let z = -22; z <= 22; z++) v.set(x, 40, z, Math.abs(z) > 18 ? trim : col);           // piani di coda
  for (let x = 66; x < 84; x++) for (let z = -88; z <= 88; z++) { v.set(x, 39, z, Math.abs(z) > 80 ? trim : col); if (x === 66 || x === 83) v.set(x, 38, z, tint(col, 0.85)); }   // ala alta
  for (const sz of [-22, 22]) {
    for (let x = 34; x < 108; x++) { const f = (x - 34) / 74, hh = f > 0.85 ? Math.round((1 - f) * 30) : 5;
      for (let z = sz - 4; z <= sz + 4; z++) for (let y = 0; y < Math.max(2, hh); y++) v.set(x, y + (f > 0.85 ? 5 - Math.max(2, hh) : 0), z, y === 0 ? 0x9aa0aa : 0xd8dce4); }   // galleggianti
    for (const x of [52, 84]) for (let y = 5; y < 28; y++) { const z = Math.round(sz * (1 - (y - 5) / 26)); v.set(x, y, z, 0x5a5e68); v.set(x + 1, y, z, 0x5a5e68); }   // montanti
    for (let y = 30; y < 39; y++) v.set(72, y, Math.round(sz * 3), 0x5a5e68);
  }
  for (let y = 26; y < 42; y++) for (let z = -2; z <= 2; z++) v.set(L, y, z, 0x2a2b33);                                   // ogiva
  for (let y = 10; y < 58; y++) v.set(L + 1, y, 0, 0x3a3d48);                                                            // elica
  for (let z = -24; z <= 24; z++) v.set(L + 1, 34, z, 0x3a3d48);
  return v;
}

export function wheel(r = 11) {                                                                 // ruota arcade: gomma nera grossa, cerchio grigio semplice
  const v = new Vox();
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const d = Math.hypot(dx, dy); if (d > r + 0.3) continue;
    for (let z = 0; z < 8; z++) v.set(dx, dy, z, d > r - 4 ? 0x18191e : z >= 6 ? (d < 2.5 ? 0x5a5e68 : 0xb8bcc6) : 0x2a2c33); }
  return v;
}

export function trainCar(cab, i = 0) {                                                          // carrozza del treno (rifinita a cubetti doppi)
  const c = new Vox(), L = 160, W = 46, H = 52;
  for (let x = 0; x < L; x++) for (let y = 4; y < H; y++) for (let z = 0; z < W; z++) {
    if (!(x === 0 || x === L - 1 || z === 0 || z === W - 1 || y === 4 || y === H - 1)) continue;
    const win = (z === 0 || z === W - 1) && y > 22 && y < 38 && x % 20 > 3 && x % 20 < 18, door = (z === W - 1 || z === 0) && (x > 24 && x < 34 || x > 126 && x < 136) && y < 44 && y > 6;
    c.set(x, y, z, win ? (hash(x >> 4, i, z) < 0.8 ? tint(0xfff0c8, 0.9 + (y - 22) * 0.01) : 0x2a3a52) : door ? 0x8d929c : (y > 12 && y < 17) ? 0xd8343a : y > 42 ? 0xd5d7dc : 0xf4f5f7, win && hash(x >> 4, i, z) < 0.8);
  }
  c.box(8, 0, 4, L - 8, 4, W - 4, COL.dark);
  if (cab) { for (let y = 24; y < 40; y++) for (let z = 6; z < W - 6; z++) c.set(L - 1, y, z, 0x1d2733); for (const z of [8, W - 12]) c.box(L - 1, 12, z, L, 15, z + 4, COL.warm, true); }
  return { v: upsample(c, 2), inside: (x, y, z) => { x >>= 1; y >>= 1; z >>= 1; return x > 0 && x < L - 1 && z > 0 && z < W - 1 && y > 4 && y < H - 1; } };
}

/* ---------- arredo (cubetti da 6,25 cm) ---------- */
export function tree(r = 10, h = 22) {
  const v = new Vox(); r *= 2; h *= 2;
  for (let y = 0; y < h; y++) { const flare = y < 4 ? 4 - y : 0; for (let x = -flare; x < 6 + flare; x++) for (let z = -flare; z < 6 + flare; z++) { if (flare && (x < 0 || x > 5) && (z < 0 || z > 5)) continue;
    v.set(x, y, z, tint(COL.wood, (x + z) % 3 === 0 ? 0.75 : 0.88 + hash(x, y >> 2, z) * 0.18)); } }
  const clumps = [[0, 0, 0, r], [r * 0.6, -r * 0.2, 0, r * 0.7], [-r * 0.6, -r * 0.1, r * 0.3, r * 0.7], [0, r * 0.5, -r * 0.3, r * 0.65], [0.2 * r, -0.3 * r, -0.6 * r, r * 0.6]];
  for (const [cx, cy, cz] of clumps.slice(1)) { const n = 12; for (let k = 0; k < n; k++) { const t = k / n; v.set(Math.round(cx * t) + 3, Math.round(h + (r * 0.4 + cy) * t), Math.round(cz * t) + 3, COL.wood); } }   // rami
  for (const [cx, cy, cz, cr] of clumps) for (let x = -cr; x <= cr; x++) for (let y = -cr; y <= cr; y++) for (let z = -cr; z <= cr; z++) {
    const d = Math.hypot(x, y * 1.15, z); if (d > cr || d < cr - 4) continue;
    const X = Math.round(cx + x) + 3, Y = Math.round(h + r * 0.4 + cy + y), Z = Math.round(cz + z) + 3;
    if (hash(X >> 1, Y >> 1, Z >> 1) < 0.08) continue;
    v.set(X, Y, Z, tint([0x3f7a35, 0x4f8a3a, 0x5f9a42, 0x356a2e][Math.floor(hash(X >> 1, Z >> 1, Y >> 1) * 4)], y > cr * 0.4 ? 1.12 : 1));
  }
  return v;
}
export function lampPost() {                                                                    // lampione in ghisa con lanterna
  const v = new Vox();
  v.box(-2, 0, -2, 6, 4, 6, COL.dark); v.box(-1, 4, -1, 5, 8, 5, 0x3a3d44); v.box(0, 8, 0, 4, 72, 4, 0x4a4d55);
  for (const y of [20, 44, 66]) v.box(-1, y, -1, 5, y + 2, 5, 0x3a3d44);
  for (let x = 2; x < 22; x++) { const y = 72 + Math.round(Math.sin((x - 2) / 20 * Math.PI) * 3); v.box(x, y, 1, x + 1, y + 2, 3, 0x4a4d55); }
  v.box(16, 62, -1, 25, 64, 5, COL.dark); v.box(17, 64, 0, 24, 70, 4, COL.dark);
  for (let x = 16; x < 25; x++) for (let z = -1; z < 5; z++) for (let y = 55; y < 62; y++) { const edge = x === 16 || x === 24 || z === -1 || z === 4; v.set(x, y, z, edge && (x === 16 || x === 24) && (z === -1 || z === 4) ? COL.dark : 0xfff0c0, !(edge && (x === 16 || x === 24) && (z === -1 || z === 4))); }
  v.box(17, 53, 0, 24, 55, 4, COL.dark); v.box(20, 70, 1, 21, 73, 3, COL.dark);
  return v;
}
export function bench() {                                                                       // panchina a doghe con fianchi in ghisa
  const v = new Vox();
  for (let x = 0; x < 28; x++) { for (const z of [0, 2, 4]) { v.set(x, 7, z, COL.wood2); v.set(x, 7, z + 1, tint(COL.wood2, 0.85)); }
    for (const y of [10, 13, 16]) { v.set(x, y, 6, COL.wood2); v.set(x, y + 1, 6, tint(COL.wood2, 0.85)); } }
  for (const x of [2, 25]) { v.box(x, 0, 0, x + 1, 7, 1, COL.dark); v.box(x, 0, 5, x + 1, 7, 6, COL.dark); v.box(x, 6, 0, x + 1, 7, 7, COL.dark); v.box(x, 7, 7, x + 1, 18, 8, COL.dark); v.box(x, 10, 0, x + 1, 11, 7, COL.dark); }
  return v;
}
export function planter() {
  const v = new Vox(); v.box(0, 0, 0, 20, 10, 20, (x, y, z) => tint(COL.concrete, y === 9 || y < 2 ? 0.86 : 0.93 + hash(x >> 1, y >> 1, z >> 1) * 0.1));
  v.box(-1, 9, -1, 21, 11, 21, tint(COL.concrete, 1.05)); v.box(1, 9, 1, 19, 11, 19, 0x4a3a2a);
  for (let k = 0; k < 14; k++) { const x = 2 + Math.floor(hash(k, 1, 7) * 16), z = 2 + Math.floor(hash(k, 2, 7) * 16); v.set(x, 11, z, hash(k, 3, 7) < 0.3 ? FLOWERS[k % 5] : 0x4f8a3a); }
  return v;
}
export function dumpster(col = 0x3f7a4a) {                                                     // cassonetto (cubetti da 3,125 cm)
  const v = new Vox(); v.box(0, 4, 0, 56, 40, 32, (x, y, z) => (y % 12 === 0 ? tint(col, 0.82) : (x % 14 === 0 && (z === 0 || z === 31)) ? tint(col, 0.88) : col));
  v.box(-2, 40, -2, 58, 44, 34, tint(col, 0.72)); v.box(-2, 44, -2, 58, 45, 30, tint(col, 0.65));
  for (const x of [10, 44]) for (let z = -4; z < -2; z++) for (let y = 30; y < 34; y++) v.set(x, y, z, 0x3a3d44);
  for (const x of [4, 48]) for (const z of [2, 26]) { v.box(x, 0, z, x + 4, 4, z + 4, COL.dark); v.box(x + 1, 1, z + 1, x + 3, 3, z + 3, 0x8d929c); }
  return v;
}
export function brickWall(len, h) {                                                            // muro di mattoni (cubetti da 6,25 cm), lungo x
  const v = new Vox(); len *= 2; h *= 2;
  for (let x = 0; x < len; x++) for (let y = 0; y < h; y++) for (let z = 0; z < 4; z++) { const row = Math.floor(y / 3), off = (row & 1) * 3;
    v.set(x, y, z, y % 3 === 2 ? 0x9a8f84 : (x + off) % 7 === 6 ? 0x8f857a : hash(Math.floor((x + off) / 7), row, 7) < 0.1 ? 0x7a4a3a : tint(0x9a5a44, 0.84 + hash(Math.floor((x + off) / 7), row, 5) * 0.22)); }
  for (let x = 0; x < len; x++) for (let z = -1; z < 5; z++) { v.set(x, h, z, 0x8d8a84); v.set(x, h + 1, z, z < 0 || z > 3 ? 0x7d7a74 : 0x9d9a94); }
  return v;
}

/* ---------- alberi in stile pixel-art: chiome con luce dall'alto a sinistra in tre toni netti, palme, cespugli (cubetti da 6,25 cm) ---------- */
const LEAF = {
  green: [0x163f1c, 0x245f26, 0x3d8a32, 0x74b84a],          // più scuro e contrastato: le chiome si staccano dall'erba
  red: [0xa3201a, 0xd8341c, 0xf2622a, 0xff9a4a],
  pink: [0x9a3a6a, 0xc8508a, 0xe880b0, 0xffb0d0],
};
const LDIR = (() => { const l = [-0.45, 0.8, 0.4], n = Math.hypot(...l); return l.map(c => c / n); })();
/** tono (0..3) per un punto della chioma con normale n: luce netta a tre bande + un po' di "macchie" */
function leafTone(nx, ny, nz, X, Y, Z) {
  const d = nx * LDIR[0] + ny * LDIR[1] + nz * LDIR[2] + (hash(X >> 2, Y >> 2, Z >> 2) - 0.5) * 0.35;
  return d > 0.62 ? 3 : d > 0.25 ? 2 : d > -0.2 ? 1 : 0;
}
function blob(v, cx, cy, cz, r, pal, seed, patch) {
  const R = Math.ceil(r + 3);
  for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) for (let z = -R; z <= R; z++) {
    const X = Math.round(cx + x), Y = Math.round(cy + y), Z = Math.round(cz + z);
    const d = Math.hypot(x, y * 1.12, z), rr = r + (hash((X >> 3) + seed, Y >> 3, Z >> 3) - 0.5) * 5 + (hash(X >> 1, Y >> 1, Z >> 1) < 0.25 ? 1 : 0);
    if (d > rr || d < rr - 4) continue;
    let p = pal; if (patch && hash((X >> 3) + 7, (Y >> 3) + seed, Z >> 3) < patch) p = LEAF.green;
    v.set(X, Y, Z, p[leafTone(x / d, y / d, z / d, X, Y, Z)]);
  }
}
/** albero a chioma tonda (verde, rosso fiorito o rosa): tronco che si apre a Y, chioma fatta di 5-7 "nuvole" */
export function bigTree(o = {}) {
  const r = o.r ?? 30, h = o.h ?? 44, seed = o.seed ?? 1, pal = LEAF[o.kind ?? 'green'], patch = o.kind === 'red' || o.kind === 'pink' ? 0.22 : 0;
  const v = new Vox(), bark = [0x5a3a22, 0x7a5030, 0x946640];
  const trunk = (x0, y0, z0, x1, y1, z1, w) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0));
    for (let k = 0; k <= n; k++) { const t = k / n, cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t, cz = z0 + (z1 - z0) * t;
      for (let a = 0; a < w; a++) for (let b = 0; b < w; b++) v.set(Math.round(cx + a - w / 2), Math.round(cy), Math.round(cz + b - w / 2), bark[a === 0 || b === w - 1 ? 0 : a === w - 1 || b === 0 ? 2 : 1]); } };
  trunk(0, 0, 0, 0, h * 0.55, 0, 7); for (let y = 0; y < 3; y++) trunk(0, y, 0, 0, y, 0, 9 - y);
  const top = h + r * 0.45, n = 5 + (seed % 3), blobs = [[0, top, 0, r * 0.8]];
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + hash(seed, k, 3) * 0.8, rad = r * (0.55 + hash(seed, k, 4) * 0.3);
    blobs.push([Math.cos(a) * rad, top + (hash(seed, k, 5) - 0.6) * r * 0.6, Math.sin(a) * rad, r * (0.5 + hash(seed, k, 6) * 0.22)]); }
  for (const [bx, by, bz] of blobs.slice(1, 4)) trunk(0, h * 0.5, 0, bx * 0.6, by - r * 0.35, bz * 0.6, 4);    // rami
  for (const [k, [bx, by, bz, br]] of blobs.entries()) blob(v, bx, by, bz, br, pal, seed + k, patch);
  return v;
}
/** palma: tronco ad anelli un po' curvo, ciuffo di foglie che ricadono, noci di cocco */
export function palm(o = {}) {
  const h = o.h ?? 120, seed = o.seed ?? 1, v = new Vox(), lean = o.lean ?? 0.1;
  const a0 = hash(seed, 3, 9) * Math.PI * 2, lx = Math.cos(a0), lz = Math.sin(a0);
  let TX = 0, TZ = 0;
  for (let y = 0; y < h; y++) {
    const t = y / h, off = lean * h * t * t; TX = Math.round(off * lx); TZ = Math.round(off * lz);
    const ring = y % 7 < 2, w = y < 4 ? 6 : 4;
    for (let x = 0; x < w; x++) for (let z = 0; z < w; z++) v.set(TX + x - (w - 4) / 2, y, TZ + z - (w - 4) / 2, ring ? (x === 0 ? 0x4a3020 : 0x5e3e26) : x === 0 || z === w - 1 ? 0x6e4a2c : x === w - 1 || z === 0 ? 0xa07650 : 0x8a6240);
  }
  const cx = TX + 2, cz = TZ + 2, cy = h + 2, fr = [0x14401e, 0x1f6a2c, 0x3a9a3c, 0x7cc452];
  for (const [dx, dz] of [[0, 0], [2, 1], [1, 2]]) v.box(cx + dx - 1, cy - 4, cz + dz - 1, cx + dx + 2, cy - 1, cz + dz + 2, 0x6a4a22);   // cocchi
  const n = 8;
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 + hash(seed, k, 1) * 0.5, L = 40 + hash(seed, k, 2) * 14, ux = Math.cos(a), uz = Math.sin(a), px = -uz, pz = ux;
    const lit = ux * LDIR[0] + uz * LDIR[2] > 0;
    for (let s = 0; s <= L; s++) {
      const t = s / L, rise = Math.sin(t * Math.PI * 0.6) * 10 - t * t * 26, y = cy + rise;
      const w = s < 4 ? 0 : Math.round(Math.sin(Math.PI * Math.min(1, t * 1.1)) * 7);
      for (let p = -w; p <= w; p++) {
        if (p !== 0 && (s + Math.abs(p)) % 3 === 0) continue;                        // fessure tra le foglioline
        const X = Math.round(cx + ux * s + px * p), Z = Math.round(cz + uz * s + pz * p), Y = Math.round(y - Math.abs(p) * 0.55);
        const tone = p === 0 ? 1 : (p > 0) === lit ? 3 : 2;
        v.set(X, Y, Z, fr[t > 0.85 ? Math.max(0, tone - 1) : tone]); v.set(X, Y - 1, Z, fr[0]);
      }
    }
  }
  return v;
}
/** cespuglio basso tondo, a volte con bacche/fiori */
export function bush(o = {}) {
  const r = o.r ?? 10, seed = o.seed ?? 1, v = new Vox(), berry = o.berry;
  blob(v, 0, r * 0.55, 0, r, LEAF.green, seed, 0);
  if (berry) for (let k = 0; k < r * 2; k++) { const a = hash(seed, k, 1) * Math.PI * 2, b = hash(seed, k, 2) * 1.2, x = Math.round(Math.cos(a) * Math.cos(b) * r), z = Math.round(Math.sin(a) * Math.cos(b) * r), y = Math.round(r * 0.55 + Math.sin(b) * r / 1.12);
    v.box(x, y, z, x + 2, y + 2, z + 2, berry); }
  return v;
}
