// Costruisce la mappa del capitolo 1 in stile voxel definito e la esporta per Godot:
//   godot/assets/city/chunk_X_Z.glb  (geometria statica a blocchi di 16 m)
//   godot/assets/city/city.json      (collisioni, luci, insegne, punti chiave della storia)
//   godot/assets/models/*.glb        (Marc e gli altri personaggi, auto, ruote, treno, pacco)
//   godot/assets/signs/*_it.glb / *_en.glb (insegne tradotte)
// Uso: node tools/vox/city.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Vox, meshVox, writeGLB, downsample, upsample, tint, hash, rnd, setSeed } from './engine.mjs';
import * as MD from './models.mjs';
const { COL } = MD;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../godot/assets');
for (const d of ['city', 'models', 'signs']) fs.mkdirSync(path.join(ROOT, d), { recursive: true });
setSeed(7);

/* ============================== RACCOLTA ============================== */
const instances = [], colliders = [], lights = [], signs = [], markers = {}, props = [];
const t0 = Date.now();
function rotPt(x, z, r) { const c = Math.round(Math.cos(r) * 1e6) / 1e6, s = Math.round(Math.sin(r) * 1e6) / 1e6; return [x * c + z * s, -x * s + z * c]; }
/* mette un modello nel mondo: centrato in pianta sui suoi limiti, base a terra; opts.col = 'box' | 'none' | [[x0,y0,z0,x1,y1,z1] in metri locali dopo il centraggio] */
function put(vox, S, x, y, z, r = 0, opts = {}) {
  if (opts.up) { vox = upsample(vox, opts.up); S /= opts.up; const ins = opts.inside, u = opts.up; if (ins) opts = { ...opts, inside: (a, b, c) => ins(Math.floor(a / u), Math.floor(b / u), Math.floor(c / u)) }; }
  const m = meshVox(vox, S, opts);
  const ox = opts.center === false ? 0 : -(m.min[0] + m.max[0]) / 2, oz = opts.center === false ? 0 : -(m.min[2] + m.max[2]) / 2, oy = opts.center === false ? 0 : -m.min[1];
  if (opts.lod) {                                                    // vicino: dettaglio pieno · lontano: cubetti doppi
    const ins = opts.inside, lv = f => meshVox(downsample(vox, f), S * f, { noise: false, nb: 0, inside: ins ? (a, b, c) => ins(f * a, f * b, f * c) && ins(f * a + f - 1, f * b + f - 1, f * c + f - 1) : undefined });
    instances.push({ m, ox, oy, oz, x, y, z, r, ns: !!opts.noShadow, lod: 'near' }, { m: lv(2), ox, oy, oz, x, y, z, r, ns: !!opts.noShadow, lod: 'far' }, { m: lv(4), ox, oy, oz, x, y, z, r, ns: false, lod: 'far2' });
  } else instances.push({ m, ox, oy, oz, x, y, z, r, ns: !!opts.noShadow, lod: '' });
  const boxes = opts.col === 'none' ? [] : Array.isArray(opts.col) ? opts.col : opts.core ? [[opts.core[0] + ox, 0, opts.core[2] + oz, opts.core[3] + ox, opts.core[4], opts.core[5] + oz]] :
    [[m.min[0] + ox, m.min[1] + oy, m.min[2] + oz, m.max[0] + ox, m.max[1] + oy, m.max[2] + oz]];
  for (const b of boxes) addBox(b, x, y, z, r);
  return { m, ox, oy, oz };
}
function addBox([x0, y0, z0, x1, y1, z1], x, y, z, r) {
  const [ax, az] = rotPt(x0, z0, r), [bx, bz] = rotPt(x1, z1, r);
  colliders.push({ x: +(x + (ax + bx) / 2).toFixed(3), y: +(y + (y0 + y1) / 2).toFixed(3), z: +(z + (az + bz) / 2).toFixed(3), sx: +Math.abs(bx - ax).toFixed(3), sy: +(y1 - y0).toFixed(3), sz: +Math.abs(bz - az).toFixed(3) });
}
const lamp = (x, y, z, color = '#ffc070', energy = 2.2, range = 14) => lights.push({ x, y, z, color, energy, range });
const mark = (name, x, y, z, rot = 0) => { markers[name] = { x, y, z, rot }; };
const sign = (key, x, y, z, rot, opts = {}) => signs.push({ key, x, y, z, rot, ...opts });

/* ============================== MAPPA ==============================
   Strade (asse in metri): croce centrale x=0 e z=0, anello esterno x=±44 e z=±40. Carreggiata ±3,5 m, marciapiede fino a ±6 m. */
const RX = [-44, 0, 44], RZ = [-40, 0, 40], HALF_W = 3.5, WALK = 6, EXT = { x0: -54, x1: 54, z0: -50, z1: 50 };
const onRoadX = (x, z) => RZ.some(c => Math.abs(z - c) < HALF_W) && x > -47.5 && x < 47.5;       // strade lungo x
const onRoadZ = (x, z) => RX.some(c => Math.abs(x - c) < HALF_W) && z > -43.5 && z < 43.5;       // strade lungo z
const isRoad = (x, z) => onRoadX(x, z) || onRoadZ(x, z);
const isWalk = (x, z) => !isRoad(x, z) && (RZ.some(c => Math.abs(z - c) < WALK) && x > -50 && x < 50 || RX.some(c => Math.abs(x - c) < WALK) && z > -46 && z < 46);
const isPark = (x, z) => x > -38 && x < -16.5 && z > 6.5 && z < 25 || Math.abs(x) > 50 || Math.abs(z) > 46;

{ // terreno (cubetti da 12,5 cm)
  const S = 0.125, g = new Vox();
  for (let X = EXT.x0 * 8; X < EXT.x1 * 8; X++) for (let Z = EXT.z0 * 8; Z < EXT.z1 * 8; Z++) {
    const x = (X + 0.5) * S, z = (Z + 0.5) * S;
    if (isRoad(x, z)) {                                                                    // asfalto (2 cubetti, quota 0,25)
      let c = tint(hash(X >> 1, 0, Z >> 1) < 0.5 ? COL.asph : COL.asph2, 0.95 + hash(Z >> 3, X >> 3, 3) * 0.08);
      if (hash(X >> 4, 4, Z >> 4) < 0.07) c = tint(c, 0.88);                               // rattoppi
      const rx = onRoadX(x, z), rz = onRoadZ(x, z);
      if (rx && !rz && RZ.some(cz => Z === cz * 8 || Z === cz * 8 - 1) && (X & 31) < 16) c = COL.line;
      if (rz && !rx && RX.some(cx => X === cx * 8 || X === cx * 8 - 1) && (Z & 31) < 16) c = COL.line;
      if (rx && RX.some(cx => Math.abs(x - cx) >= 3.75 && Math.abs(x - cx) < 5.5) && (Z & 7) < 4) c = COL.line;   // strisce pedonali
      if (rz && RZ.some(cz => Math.abs(z - cz) >= 3.75 && Math.abs(z - cz) < 5.5) && (X & 7) < 4) c = COL.line;
      const mh = ((X & 63) - 32) ** 2 + ((Z & 63) - 20) ** 2;                               // tombini
      if (mh < 10 && hash(X >> 6, 8, Z >> 6) < 0.5 && c !== COL.line) c = mh < 7 ? ((X + Z) % 2 ? 0x2a2b32 : 0x45464f) : 0x55565f;
      g.set(X, 0, Z, tint(c, 0.9)); g.set(X, 1, Z, c);
    } else {                                                                               // marciapiedi, prati e piazze (4 cubetti, quota 0,5)
      const walk = isWalk(x, z), curb = walk && (isRoad(x + S, z) || isRoad(x - S, z) || isRoad(x, z + S) || isRoad(x, z - S));
      const park = isPark(x, z);
      let c;
      if (curb) c = (X & 7) === 0 || (Z & 7) === 0 ? tint(COL.curb, 0.85) : COL.curb;
      else if (walk) c = ((X & 3) === 0 || (Z & 3) === 0) ? COL.walk2 : tint(COL.walk, 0.94 + hash(X >> 2, 1, Z >> 2) * 0.12);
      else if (park) c = tint(hash(X >> 1, 1, Z >> 1) < 0.5 ? COL.grass : COL.grass2, 0.9 + hash(Z >> 1, 2, X >> 1) * 0.16);
      else c = ((X % 12 === 0) || (Z % 12 === 0)) ? COL.walk2 : tint(COL.plaza, 0.94 + hash(Math.floor(X / 12), 2, Math.floor(Z / 12)) * 0.12);
      for (let y = 0; y < 3; y++) g.set(X, y, Z, curb ? tint(COL.curb, 0.9) : COL.walk2);
      g.set(X, 3, Z, c);
      if (park && hash(X, 5, Z) < 0.006) g.set(X, 4, Z, [0xf4c542, 0xffffff, 0xe8414f, 0xb58be0][Math.floor(hash(Z, 5, X) * 4)]);
      else if (park && hash(X, 6, Z) < 0.02) g.set(X, 4, Z, tint(COL.grass2, 1.15));
    }
  }
  put(g, S, 0, 0, 0, 0, { center: false, noBottom: true, col: 'none', noise: false, noShadow: true });
  // collisioni del terreno: asfalto a quota 0,25 ovunque, poi i blocchi rialzati (marciapiedi e piazze) a 0,5
  colliders.push({ x: 0, y: -0.5, z: 0, sx: EXT.x1 - EXT.x0, sy: 1.5, sz: EXT.z1 - EXT.z0 });
  const xs = [EXT.x0, -47.5, -40.5, -3.5, 3.5, 40.5, 47.5, EXT.x1], zs = [EXT.z0, -43.5, -36.5, -3.5, 3.5, 36.5, 43.5, EXT.z1];
  for (let i = 0; i < xs.length - 1; i += 2) for (let j = 0; j < zs.length - 1; j += 2) colliders.push({ x: (xs[i] + xs[i + 1]) / 2, y: 0.375, z: (zs[j] + zs[j + 1]) / 2, sx: xs[i + 1] - xs[i], sy: 0.25, sz: zs[j + 1] - zs[j] });
  // fuori dall'anello: fasce di marciapiede rialzate oltre le strade
  for (const [x0, x1, z0, z1] of [[EXT.x0, EXT.x1, EXT.z0, -43.5], [EXT.x0, EXT.x1, 43.5, EXT.z1], [EXT.x0, -47.5, -43.5, 43.5], [47.5, EXT.x1, -43.5, 43.5]]) colliders.push({ x: (x0 + x1) / 2, y: 0.375, z: (z0 + z1) / 2, sx: x1 - x0, sy: 0.25, sz: z1 - z0 });
}
const G = 0.5;   // quota dei marciapiedi e delle piazze

/* ---------- edifici ---------- */
function house(o, x, z, r) {
  const b = MD.building(o);
  const p = put(b.v, MD.SB, x, G, z, r, { inside: b.inside, noise: false, lod: true, core: [0, 0, 0, b.W * MD.SB, b.height, b.D * MD.SB] });
  return { ...b, ...p };
}
const PAL = [{ wall: 0xc8744a, roof: 0x6a3a2a, shutter: 0x2f5d8a }, { wall: 0xe9d68f, plaster: true, roof: 0x8a3a2a, shutter: 0x3f7a4a }, { wall: 0x8fc6e8, plaster: true, roof: 0x3b4a5a, shutter: 0xa03a2e },
  { wall: 0xb5654a, roof: 0x4a3a30, shutter: 0x3f7a4a }, { wall: 0xf2c9a0, plaster: true, roof: 0x7a3a2a, shutter: 0x2f5d8a }, { wall: 0x9a8a7a, roof: 0x3b3e46, shutter: 0x6b2a2a }];
const rowHouse = (i, x, z, r, extra = {}) => house({ w: 8.25, d: 7.5, floors: 3 + (i % 2), flowers: true, balcony: i % 2 === 0, doorA: 28, ...PAL[i % PAL.length], ...extra }, x, z, r);

// NO: fila sud (verso la strada centrale) con il fruttivendolo di Nora, fila nord verso l'anello
rowHouse(0, -27.6, -10.4, 0);
const fruit = rowHouse(1, -18.8, -10.4, 0, { shop: 0x3f9a4a, doorA: undefined, floors: 3 });
rowHouse(2, -10.0, -10.4, 0);
sign('fruit', -18.8, G + 2.45, -6.2, 0); mark('fruit_shop', -18.8, G, -5.6, Math.PI);
{ const v = new Vox(); for (let k = 0; k < 4; k++) { for (let x = k * 18; x < k * 18 + 16; x++) for (let y = 0; y < 8; y++) for (let z = 0; z < 12; z++) if (x === k * 18 || x === k * 18 + 15 || z === 0 || z === 11 || y === 0) v.set(x, y, z, tint(COL.wood2, 0.85 + hash(x, y, z) * 0.25));
  for (let x = k * 18 + 1; x < k * 18 + 15; x++) for (let z = 1; z < 11; z++) { const fc = [0xd8343a, 0xf39a2c, 0xf4d03f, 0x8cc63f][k]; v.set(x, 8, z, (x + z) % 3 === 0 ? tint(fc, 0.8) : fc); if ((x + z) % 4 === 0) v.set(x, 9, z, fc); } }
  put(v, 0.0625, -18.8, G, -5.9, 0, { up: 2 }); }
for (let i = 0; i < 3; i++) rowHouse(3 + i, -27.6 + i * 8.8, -29.6, Math.PI);

// NE: Bar Centrale e torre di uffici verso la strada centrale, ospedale verso l'anello nord
const bar = house({ w: 10, d: 8, floors: 2, wall: 0x6a4a3e, roof: 0x2b2522, shutter: 0x1b1c20, shop: 0xc8283a, shopLight: 0xffb347, litRate: 0.7, curtain: 0x8a2a2a }, 12, -10.6, 0);
sign('bar', 12, G + 3.0, -6.42, 0, { scale: 2 }); lamp(12, 2.9, -5.9, '#ff7ac8', 1.2, 7);
mark('bar_door', 12, G, -6.2, Math.PI); mark('marc_room', 12, G, -6.2, Math.PI);
{ const v = new Vox(); for (const tx of [0, 48]) { v.box(tx + 8, 0, 8, tx + 10, 12, 10, COL.dark); for (let x = tx + 1; x < tx + 17; x++) for (let z = 1; z < 17; z++) if (Math.hypot(x - tx - 9, z - 9) < 8) v.set(x, 12, z, 0xf4f4f2);
  for (const cx of [tx - 7, tx + 21]) { v.box(cx, 7, 3, cx + 5, 8, 14, 0xc8283a); v.box(cx + (cx < tx ? 0 : 4), 8, 3, cx + (cx < tx ? 1 : 5), 16, 14, 0xc8283a); for (const lz of [3, 13]) v.box(cx + 1, 0, lz, cx + 2, 7, lz + 1, COL.dark); } }
  put(v, 0.0625, 12, G, -5.0, 0, { up: 2, col: [[-2.2, 0, -0.55, -0.6, 1.0, 0.55], [0.6, 0, -0.55, 2.2, 1.0, 0.55]] }); props.push({ kind: 'sitters', x: 12, z: -5.0 }); }
{ // torre di uffici in vetro (cubetti da 6,25 cm): pannelli uniformi per finestra, marcapiani, montanti, ingresso illuminato
  const v = new Vox(), W = 160, D = 160, H = 480, FL = 48;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
    if (!(x === 0 || x === W - 1 || z === 0 || z === D - 1)) continue;
    const a = x + z, fl = Math.floor(y / FL), yy = y % FL, band = yy < 6, sill = yy === 6, mull = a % 20 < 2, cell = fl * 97 + Math.floor(a / 20), lit = hash(cell, 1, 3) < 0.4;
    const blind = lit && hash(cell, 4, 4) < 0.3 && yy > 36;
    let c = band ? (yy === 5 ? 0x8f97a7 : 0xa7afbf) : sill ? 0x6d7480 : mull ? 0x7d8697 : blind ? 0xd8d0c0 : lit ? (hash(cell, 2, 2) < 0.5 ? COL.cold : COL.warm) : (hash(cell, 5, 5) < 0.3 ? 0x2a4060 : 0x1c2e48);
    v.set(x, y, z, c, !band && !sill && !mull && lit);
  }
  for (let y = 0; y < H; y++) if (y % FL >= 6) for (const [x, z] of [[-1, -1], [W, -1], [-1, D], [W, D]]) v.set(x, y, z, 0x8d929c);       // spigoli
  v.box(-4, 0, -4, W + 4, 20, D + 4, (x, y, z) => (y === 19 ? 0x7d8290 : tint(0x8d929c, 0.92 + hash(x >> 2, y >> 2, z >> 2) * 0.1)));
  v.clear(56, 0, D + 2, 104, 18, D + 4);
  for (let x = 56; x < 104; x++) for (let y = 0; y < 18; y++) v.set(x, y, D + 2, (x - 56) % 12 < 1 || y === 17 ? 0x6d7480 : COL.warm, !((x - 56) % 12 < 1 || y === 17));
  for (let x = 52; x < 108; x++) for (let z = D + 4; z < D + 16; z++) v.set(x, 20, z, 0x7d8290);                                          // pensilina d'ingresso
  v.box(-4, H, -4, W + 4, H + 8, D + 4, 0x8d929c); v.box(32, H + 8, 32, 64, H + 24, 64, 0x6f7480); v.box(100, H + 8, 100, 104, H + 60, 104, 0x8d929c); v.set(101, H + 60, 101, 0xff3020, true); v.set(102, H + 60, 102, 0xff3020, true);
  put(v, MD.SB, 27, G, -12.0, 0, { lod: true, noise: false, inside: (x, y, z) => x > 0 && x < W - 1 && z > 0 && z < D - 1 && y >= 0 && y < H });
}
const hosp = house({ w: 14, d: 9, floors: 3, wall: 0xf4f6f8, plaster: true, roof: 0x7a7d86, shutter: null, base: 0x8fb8d8, doorA: 51, doorLit: true, canopy: 0xe8302a, door: 0x8fbcd6, cross: true, flatRoof: true, litRate: 0.75, curtain: 0xd8e8f0 }, 22, -29.0, Math.PI);
sign('hospital', 22, G + 7.6, -34.6, Math.PI); mark('hospital_door', 22 - 0.0, G, -34.3, Math.PI);

// SO: hotel verso la strada centrale, vicolo sul retro chiuso da un muro, parco a ovest, case verso l'anello sud
const hotel = house({ w: 9, d: 8.5, floors: 6, wall: 0xe8dcc2, plaster: true, roof: 0x7a3a2a, shutter: 0x6b2a2a, balcony: true, doorA: 31, doorLit: true, canopy: 0xc8463a, backDoorA: 28 }, -11, 10.85, Math.PI);
sign('hotel', -15.4, G + 6.0, 6.45, Math.PI, { vertical: true });
put(MD.brickWall(78, 24), MD.SB, -11.2, G, 18.9, 0);                                           // muro del vicolo (z 18,8-19,0)
put(MD.dumpster(0x3f7a4a), MD.SP, -14.0, G, 16.2, 0); put(MD.dumpster(0x2f5d8a), MD.SP, -7.9, G, 18.1, 0);
{ const v = new Vox(); for (let k = 0; k < 6; k++) v.box(k * 3 % 7, k * 4, (k * 5) % 6, (k * 3 % 7) + 9, k * 4 + 4, ((k * 5) % 6) + 7, tint(0xa77a4a, 0.85 + hash(k, 1, 2) * 0.3)); put(v, 0.0625, -15.2, G, 18.2, 0.3, { up: 2 }); }   // cartoni accatastati
mark('alley_courier', -10.5, G, 17.6, 0); mark('alley_pickup', -10.5, G, 16.6, Math.PI); mark('alley_exit_east', -5.6, G, 17.0, Math.PI / 2);
lamp(-11.0, 3.2, 15.4, '#ffb070', 0.7, 6);                                                       // unica luce fioca nel vicolo
for (let i = 0; i < 3; i++) rowHouse(i + 1, -27.6 + i * 8.8, 29.6, 0);
/** alberi in stile pixel-art: 'palm', 'green', 'red', 'pink' (chioma tonda) o 'bush' */
function plantTree(kind, x, z, seed, y = G) {
  const v = kind === 'palm' ? MD.palm({ h: 96 + (seed % 4) * 12, seed }) : kind === 'bush' ? MD.bush({ r: 8 + (seed % 5), seed, berry: [0xe03a3a, 0xf08ac0, null][seed % 3] })
    : MD.bigTree({ kind, r: 24 + (seed % 4) * 3, h: 36 + (seed % 5) * 3, seed });
  const res = put(v, MD.SB, x, y, z, 0, { lod: true, col: 'none', noise: false });
  if (kind !== 'bush') colliders.push({ x: x + res.ox, y: y + 1.5, z: z + res.oz, sx: 0.45, sy: 3, sz: 0.45 });
}
for (const [k, [x, z, kind]] of [[-33, 10, 'green'], [-27, 22, 'red'], [-35, 21, 'palm'], [-21, 21.5, 'palm'], [-24, 9.5, 'green'], [-36, 15, 'palm'], [-19, 13, 'red']].entries()) plantTree(kind, x, z, k + 3);
for (const [k, [x, z]] of [[-30, 12], [-22, 18], [-34, 18.5], [-25, 20], [-20, 10], [-31, 23]].entries()) plantTree('bush', x, z, k);
put(MD.bench(), MD.SB, -25, G, 14.5, 0); put(MD.bench(), MD.SB, -31, G, 16, Math.PI / 2);
{ const v = new Vox(); for (let x = -28; x <= 28; x++) for (let z = -28; z <= 28; z++) { const d = Math.hypot(x, z); if (d <= 28) { v.set(x, 0, z, tint(COL.concrete, 0.9 + hash(x, 0, z) * 0.15)); if (d > 25) v.box(x, 1, z, x + 1, 7, z + 1, tint(COL.concrete, 0.92 + hash(x, 3, z) * 0.12)); else v.set(x, 1 + (hash(x, 1, z) < 0.3 ? 1 : 0), z, hash(x, 2, z) < 0.5 ? 0x5ec8f0 : 0x8adcf7, true); } }
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) if (Math.hypot(x, z) < 5) v.box(x, 1, z, x + 1, 12, z + 1, COL.concrete);
  for (let y = 12; y < 30; y++) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1]]) v.set(dx, y, dz, 0xbfeaff, true);
  put(v, 0.0625, -29, G, 15.5, 0, { up: 2 }); lamp(-29, 1.4, 15.5, '#7fd8ff', 0.8, 8); }

// SE: polizia e distributore verso la strada centrale, case verso l'anello sud, scale della stazione
house({ w: 10, d: 8, floors: 2, wall: 0xf2f4f8, plaster: true, roof: 0x5a6070, shutter: 0x2453b0, base: 0x2453b0, doorA: 35, doorLit: true, canopy: 0x2453b0, door: 0x8fbcd6 }, 12, 10.6, Math.PI);
sign('police', 12, G + 3.1, 6.45, Math.PI); mark('police_door', 12, G, 6.2, 0);
{ const v = new Vox(), red = 0xd8343a;
  v.box(0, 0, 0, 72, 1, 56, (x, y, z) => tint(COL.concrete, 0.9 + hash(x, y, z) * 0.12));
  for (const px of [12, 58]) for (const pz of [8, 48]) v.box(px, 1, pz, px + 3, 36, pz + 3, COL.white);
  v.box(6, 36, 4, 66, 40, 54, red); v.box(6, 40, 4, 66, 41, 54, 0xffffff);
  for (let x = 10; x < 62; x += 8) v.box(x, 35, 10, x + 5, 36, 48, 0xfff2d0, true);
  for (const px of [24, 44]) { v.box(px, 1, 22, px + 6, 2, 34, COL.white); v.box(px + 1, 2, 25, px + 5, 16, 31, 0xf4f4f6); v.box(px + 1, 13, 25, px + 5, 16, 31, red); v.box(px + 5, 9, 26, px + 6, 12, 30, 0x3aff8a, true); v.box(px, 6, 24, px + 1, 9, 26, COL.dark); }
  put(v, 0.125, 27, G, 10.6, Math.PI, { up: 2, col: [[-4.5, 0, -3.5, 4.5, 0.15, 3.5], [-3.1, 0, -0.6, -2.0, 2, 0.8], [-0.6, 0, -0.6, 0.5, 2, 0.8]] });
  sign('gas', 27, G + 4.6, 6.95, Math.PI); lamp(27, 4.3, 10.6, '#fff2d8', 1.6, 12); }
for (let i = 0; i < 3; i++) rowHouse(i + 2, 12 + i * 8.8, 29.6, 0);

/* ---------- viadotto del treno FUORI dalla strada (x = 51,5, oltre il marciapiede esterno) con stazione, scale e corrimano ---------- */
const DECK = G + 6.0, PLAT = G + 6.5;                                                             // piano del binario e della banchina
{
  const S = 0.25, v = new Vox(), X0 = 198, X1 = 214;                                             // impalcato x 49,5..53,5 m
  for (let Z = -520; Z < 520; Z++) {
    v.box(X0, 23, Z, X1, 26, Z + 1, (x, y, z) => tint(COL.concrete, 0.9 + hash(x >> 1, y, z >> 1) * 0.12)); v.set(X1 - 1, 26, Z, 0x9a958c); v.set(X1 - 1, 27, Z, 0x9a958c);
    if (Z % 3 === 0) v.box(X0 + 3, 26, Z, X1 - 3, 27, Z + 1, 0x6b5544);
  }
  for (let Z = -520; Z < 520; Z++) for (const x of [X0 + 5, X1 - 6]) v.set(x, 27, Z, 0x8d929c);
  const pillarsZ = []; for (let z = -126; z <= 126; z += 10) pillarsZ.push(z);
  for (const z of pillarsZ) { v.box(X0 + 5, Math.abs(z) > 50 ? -8 : 0, z * 4 - 3, X0 + 11, 23, z * 4 + 3, (x, y, zz) => tint(0xa8a39a, 0.9 + hash(x, y >> 1, zz) * 0.12)); v.box(X0 + 1, 21, z * 4 - 3, X1 - 1, 23, z * 4 + 3, 0x9a958c); }
  put(v, S, 0, 0, 0, 0, { center: false, col: 'none', noise: false, up: 2 });
  colliders.push({ x: 51.5, y: DECK - 0.375, z: 0, sx: 4, sy: 0.75, sz: 260 });
  for (const z of pillarsZ) colliders.push({ x: 51.5, y: DECK / 2, z, sx: 1.5, sy: DECK, sz: 1.5 });
}
{ // stazione (disegnata a cubetti da 12,5 cm, esportata a 6,25): banchina, pensilina, panchine, biglietteria automatica, tabellone, scale con corrimano, cartelli USCITA
  const S = 0.125, v = new Vox(), px0 = 46.0 * 8, px1 = 49.5 * 8, pz0 = 12 * 8, pz1 = 32 * 8, py = PLAT * 8;
  const conc = (x, y, z) => tint(0xd9d6cf, 0.93 + hash(x >> 2, y, z >> 2) * 0.08);
  v.box(px0, py - 3, pz0, px1, py, pz1, conc);                                                    // banchina
  for (let z = pz0; z < pz1; z++) { v.set(px1 - 1, py - 1, z, 0xf2c230); v.set(px1 - 2, py - 1, z, 0xf2c230); v.set(px1 - 4, py - 1, z, (z & 1) ? 0xbab5ab : 0xd9d6cf); }
  for (const z of [15, 22, 29]) v.box(px1 - 12, 4, z * 8 - 2, px1 - 8, py - 3, z * 8 + 2, (x, y, zz) => tint(0xa8a39a, 0.9 + hash(x, y >> 1, zz) * 0.1));   // sostegni sul marciapiede
  // ringhiera lato strada e testata nord (passamano + montanti fitti)
  for (let z = pz0; z < pz1; z++) { v.set(px0, py + 8, z, COL.steel); v.set(px0, py + 7, z, 0x6d7078); if (z % 3 === 0) for (let y = py; y < py + 8; y++) v.set(px0, y, z, 0x6d7078); }
  for (let x = px0; x < px1; x++) { v.set(x, py + 8, pz0, COL.steel); if (x % 3 === 0) for (let y = py; y < py + 8; y++) v.set(x, y, pz0, 0x6d7078); }
  // testata sud: ringhiera con varco per le scale (x 47,8..49,4)
  const sx0 = Math.round(47.8 * 8), sx1 = Math.round(49.4 * 8);
  for (let x = px0; x < sx0; x++) { v.set(x, py + 8, pz1 - 1, COL.steel); if (x % 3 === 0) for (let y = py; y < py + 8; y++) v.set(x, y, pz1 - 1, 0x6d7078); }
  // pensilina con travi e luci
  for (const z of [14, 20, 26, 31]) { v.box(px0 + 4, py, z * 8, px0 + 6, py + 26, z * 8 + 2, 0x4a4d55); v.box(px0 + 4, py + 24, z * 8, px1 + 2, py + 26, z * 8 + 2, 0x4a4d55); }
  v.box(px0 - 2, py + 26, pz0 + 6, px1 + 4, py + 28, pz1 - 2, 0x2f6fd6); for (let z = pz0 + 6; z < pz1 - 2; z++) v.set(px0 - 2, py + 25, z, 0x24559e);
  for (let z = pz0 + 12; z < pz1 - 8; z += 24) v.box(px0 + 10, py + 25, z, px1 - 6, py + 26, z + 3, 0xfff2d8, true);
  // panchine, biglietteria automatica, tabellone delle partenze
  for (const z of [16.5, 23.5]) { const bz = z * 8; v.box(px0 + 3, py + 3, bz, px0 + 7, py + 4, bz + 14, COL.wood2); v.box(px0 + 2, py + 4, bz, px0 + 3, py + 8, bz + 14, COL.wood2); for (const dz of [1, 12]) v.box(px0 + 3, py, bz + dz, px0 + 6, py + 3, bz + dz + 1, COL.dark); }
  { const tz = 27.5 * 8; v.box(px0 + 2, py, tz, px0 + 6, py + 14, tz + 6, 0x2453b0); v.box(px0 + 6, py + 8, tz + 1, px0 + 7, py + 12, tz + 5, 0x7fd0ff, true); v.box(px0 + 6, py + 5, tz + 2, px0 + 7, py + 6, tz + 4, 0xf2c230); }
  { const bz = 19.5 * 8; v.box(px0 + 5, py + 16, bz, px0 + 7, py + 23, bz + 16, 0x1b1c20); for (let r = 0; r < 3; r++) for (let z = bz + 1; z < bz + 15; z++) if ((z + r) % 3) v.set(px0 + 7, py + 21 - r * 2, z, 0xffb030, true); }
  // frecce verdi dipinte sulla banchina: indicano l'uscita (scale in fondo, lato sud)
  { const mx = Math.round(47.9 * 8); for (const zc of [15, 18.5, 22, 25.5, 29]) { const tz = zc * 8; for (let i = 0; i < 6; i++) for (let t = 0; t < 2; t++) { v.set(mx + i, py - 1, tz - i - t, 0x3aff8a, true); v.set(mx - i, py - 1, tz - i - t, 0x3aff8a, true); } } }
  // scale: dal varco sud della banchina scendono verso sud fino al marciapiede esterno (26 gradini da 25 cm, pedata 45 cm)
  const N = 26, rise = (PLAT - G) / N, run = 0.45;
  for (let k = 0; k < N; k++) {
    const z0 = Math.round((32 + k * run) * 8), z1 = Math.round((32 + (k + 1) * run) * 8), top = Math.round((PLAT - (k + 1) * rise) * 8);
    v.box(sx0, G * 8, z0, sx1, top, z1, (x, y, z) => (y === top - 1 && z >= z1 - 1 ? 0xf2c230 : tint(0xc9c4bb, 0.93 + hash(x >> 2, y, z) * 0.08)));
    // corrimano su entrambi i lati: montanti e passamano che seguono la pendenza
    for (const x of [sx0 - 1, sx1]) { for (let y = top; y < top + 8; y++) if ((z0 & 3) < 2) v.set(x, y, z0, 0x6d7078); for (let z = z0; z < z1; z++) v.set(x, top + 8, z, COL.steel); }
  }
  put(v, S, 0, 0, 0, 0, { center: false, col: 'none', noise: false, up: 2 });
  // collisioni della stazione
  colliders.push({ x: 47.75, y: PLAT - 0.2, z: 22, sx: 3.5, sy: 0.4, sz: 20 });
  colliders.push({ x: 46.0, y: PLAT + 0.55, z: 22, sx: 0.15, sy: 1.1, sz: 20 });                 // ringhiera lato strada
  colliders.push({ x: 47.75, y: PLAT + 0.55, z: 12.05, sx: 3.5, sy: 1.1, sz: 0.15 });            // testata nord
  colliders.push({ x: (46.0 + 47.8) / 2, y: PLAT + 0.55, z: 31.9, sx: 1.8, sy: 1.1, sz: 0.15 }); // testata sud (fino al varco)
  for (const z of [14, 20, 26, 31]) colliders.push({ x: 46.65, y: PLAT + 1.6, z: z + 0.125, sx: 0.25, sy: 3.2, sz: 0.25 });
  for (const z of [16.5, 23.5]) colliders.push({ x: 46.6, y: PLAT + 0.3, z: z + 0.9, sx: 0.7, sy: 0.6, sz: 1.75 });
  colliders.push({ x: 46.5, y: PLAT + 0.9, z: 27.9, sx: 0.6, sy: 1.8, sz: 0.75 });
  colliders.push({ x: 47.87, y: PLAT + 3.375, z: 22.25, sx: 4.25, sy: 0.25, sz: 19.0 });          // tetto della pensilina (ferma anche la telecamera)
  for (const z of [15, 22, 29]) colliders.push({ x: 48.25, y: (G + PLAT) / 2, z, sx: 0.5, sy: PLAT - G, sz: 0.5 });
  for (let k = 0; k < N; k++) { const top = PLAT - (k + 1) * rise, zc = 32 + (k + 0.5) * run;
    colliders.push({ x: 48.6, y: +((G + top) / 2).toFixed(3), z: +zc.toFixed(3), sx: 1.6, sy: +(top - G).toFixed(3), sz: run });
    for (const x of [47.75, 49.45]) colliders.push({ x, y: +(top + 0.5).toFixed(3), z: +zc.toFixed(3), sx: 0.1, sy: 1.0, sz: run + 0.02 }); }
  sign('station', 45.7, PLAT + 2.75, 22, -Math.PI / 2, { scale: 2 });
  sign('exit', 48.6, PLAT + 2.6, 31.75, 0, {}); sign('exit', 48.6, PLAT + 2.6, 31.95, Math.PI, {});
  lamp(47.6, PLAT + 2.9, 16, '#dfe8ff', 1.3, 11); lamp(47.6, PLAT + 2.9, 27, '#dfe8ff', 1.3, 11); lamp(48.6, PLAT + 1.8, 33, '#bfffd0', 0.9, 8); lamp(48.6, G + 2.5, 44, '#ffc070', 1.2, 9);
  mark('train_platform', 48.3, PLAT, 21, -0.35); mark('station_stairs_top', 48.6, PLAT, 31.2, 0); mark('station_stairs_bottom', 48.6, G, 44.5, 0);
  markers.train_line = { x: 51.5, y: DECK + 0.25, z0: -130, z1: 130 };
}

/* ---------- arredo urbano: lampioni lungo tutti i marciapiedi, semafori, fioriere, idranti ---------- */
const lampAt = (x, z, faceRot) => { put(MD.lampPost(), MD.SB, x, G, z, faceRot, { center: false, col: [[0, 0, 0, 0.25, 4.6, 0.25]] }); const [dx, dz] = rotPt(1.28, 0.12, faceRot); lamp(x + dx, G + 3.6, z + dz); };
for (const cz of RZ) for (const s of [-1, 1]) for (let x = -40; x <= 40; x += 13) { if (RX.some(cx => Math.abs(x - cx) < 8)) continue; lampAt(x, cz + s * 5.4, s < 0 ? Math.PI / 2 : -Math.PI / 2); }
for (const cx of RX) for (const s of [-1, 1]) for (let z = -34; z <= 34; z += 13) { if (RZ.some(cz => Math.abs(z - cz) < 8) || (cx === 44 && s > 0 && z > 6 && z < 46)) continue; lampAt(cx + s * 5.4, z, s < 0 ? 0 : Math.PI); }
const tls = [];
for (const [cx, cz] of [[0, 0], [-44, 0], [44, 0], [0, -40], [0, 40]]) for (const [dx, dz, r] of [[4.8, -4.8, 0], [-4.8, 4.8, Math.PI], [4.8, 4.8, Math.PI / 2], [-4.8, -4.8, -Math.PI / 2]]) {
  const x = cx + dx, z = cz + dz; if (Math.abs(x) > 47 || Math.abs(z) > 43) continue;
  const v = new Vox(); v.box(0, 0, 0, 2, 52, 2, 0x4a4d55); v.box(-2, 52, -1, 4, 68, 2, COL.dark); for (let y = 54; y < 68; y += 2) v.box(-3, y, -1, -2, y + 1, 2, 0x22232a);
  put(v, 0.0625, x, G, z, r, { up: 2, col: [[-0.06, 0, -0.06, 0.06, 4, 0.06]] }); tls.push({ x, z, rot: r, axis: Math.abs(Math.sin(r)) > 0.5 ? 'z' : 'x' });
}
for (const [x, z] of [[-24, -7.1], [-13, -7.1], [19, -7.1], [-21, 7.1], [17, 7.1], [-30, -32.9], [30, 32.9]]) { put(MD.planter(), MD.SB, x, G, z); if ((x + z) % 2) plantTree('palm', x, z, (x * 7 + z) & 15, G + 0.69); else put(MD.bush({ r: 9, seed: x & 7, berry: 0xf08ac0 }), MD.SB, x, G + 0.69, z, 0, { lod: true, col: 'none', noise: false }); }
{ const v = new Vox(); v.box(0, 0, 0, 6, 12, 6, 0xd83a2e); v.box(-2, 6, 2, 8, 8, 4, 0xd83a2e); v.box(1, 12, 1, 5, 14, 5, 0xe8524a); for (const [x, z] of [[7, 6.5], [-7, -6.6], [-30, 6.4]]) put(v, 0.0625, x, G, z, 0, { up: 2 }); }
for (const [x, z] of [[-4, -6.3], [27, 6.4], [-36, -6.3], [6.4, 30]]) props.push({ kind: 'bin', x, z });

/* ---------- città sull'acqua: muro della banchina tutto intorno (fino a 1,5 m sotto il livello del suolo) e ringhiera ---------- */
{ const S = 0.25, q = new Vox(), X0 = EXT.x0 * 4, X1 = EXT.x1 * 4, Z0 = EXT.z0 * 4, Z1 = EXT.z1 * 4;
  const stone = (x, y, z) => y === 1 ? tint(0xcfc9bd, 0.95 + hash(x, 1, z) * 0.06) : y < -2 ? tint(0x4f5a55, 0.9 + hash(x >> 1, y, z >> 1) * 0.15) : tint(0x9a958c, 0.88 + hash(x >> 1, y, z >> 1) * 0.15);
  for (let X = X0 - 1; X <= X1; X++) for (const Z of [Z0 - 1, Z1]) for (let y = -6; y < 2; y++) q.set(X, y, Z, stone(X, y, Z));
  for (let Z = Z0; Z < Z1; Z++) for (const X of [X0 - 1, X1]) for (let y = -6; y < 2; y++) q.set(X, y, Z, stone(X, y, Z));
  put(q, S, 0, 0, 0, 0, { center: false, col: 'none', noise: false, noShadow: true, up: 2 });
  const r = new Vox(), x0 = EXT.x0 * 8, x1 = EXT.x1 * 8, z0 = EXT.z0 * 8, z1 = EXT.z1 * 8, gy = G * 8;
  const rail = (x, z, post) => { r.set(x, gy + 7, z, COL.steel); r.set(x, gy + 4, z, 0x6d7078); if (post) for (let y = gy; y < gy + 7; y++) r.set(x, y, z, 0x4a4d55); };
  for (let x = x0; x < x1; x++) { rail(x, z0, x % 16 === 0); rail(x, z1 - 1, x % 16 === 0); }
  for (let z = z0; z < z1; z++) { rail(x0, z, z % 16 === 0); rail(x1 - 1, z, z % 16 === 0); }
  put(r, 0.125, 0, 0, 0, 0, { center: false, col: 'none', noise: false, up: 2 });
  for (const z of [EXT.z0, EXT.z1]) colliders.push({ x: 0, y: G + 1.0, z, sx: EXT.x1 - EXT.x0, sy: 2.0, sz: 0.3 });
  for (const x of [EXT.x0, EXT.x1]) colliders.push({ x, y: G + 1.0, z: 0, sx: 0.3, sy: 2.0, sz: EXT.z1 - EXT.z0 }); }

/* ---------- sfondo: alberi oltre l'anello ---------- */
{ const spots = []; for (let z = -42; z <= 42; z += 7) spots.push([-52, z]); for (let x = -48; x <= 44; x += 7) { spots.push([x, -48]); spots.push([x, 48]); }
  for (const [k, [x, z]] of spots.entries()) { if (isRoad(x, z) || isWalk(x, z) || x > 45) continue; plantTree(['palm', 'green', 'palm', 'red', 'green', 'palm', 'pink'][k % 7], x, z, k); if (k % 2) plantTree('bush', x + 2.5, z + 1.5, k); } }

/* ============================== ESPORTAZIONE ============================== */
const CH = 16, chunks = new Map();
for (const inst of instances) {
  const { m, ox, oy, oz, x, y, z, r, ns, lod } = inst, c = Math.cos(r), s = Math.sin(r), nf = m.glow.length;
  for (let f = 0; f < nf; f++) {
    let cxs = 0, czs = 0; const wp = [];
    for (let v = 0; v < 4; v++) { const i = (f * 4 + v) * 3, lx = m.pos[i] + ox, ly = m.pos[i + 1] + oy, lz = m.pos[i + 2] + oz, wx = x + lx * c + lz * s, wz = z - lx * s + lz * c; wp.push(wx, y + ly, wz); cxs += wx; czs += wz; }
    // i modelli con più livelli di dettaglio stanno interi nel blocco del loro centro: vicino e lontano si danno il cambio senza buchi
    const kx = lod ? Math.floor(x / CH) : Math.floor(cxs / 4 / CH), kz = lod ? Math.floor(z / CH) : Math.floor(czs / 4 / CH);
    const key = (lod ? lod + '_' : ns ? 'ground_' : 'chunk_') + kx + '_' + kz;
    if (!chunks.has(key)) chunks.set(key, { pos: [], col: [], glow: [] });
    const ch = chunks.get(key); for (const q of wp) ch.pos.push(+q.toFixed(4)); for (let v = 0; v < 16; v++) ch.col.push(m.col[f * 16 + v]); ch.glow.push(m.glow[f]);
  }
}
let totalFaces = 0;
for (const f of fs.readdirSync(path.join(ROOT, 'city'))) if (f.endsWith('.glb')) fs.unlinkSync(path.join(ROOT, 'city', f));
const chunkList = [];
for (const [key, ch] of chunks) { const [ix, iz] = key.split('_').slice(-2).map(Number), cx0 = ix * CH + CH / 2, cz0 = iz * CH + CH / 2;   // coordinate locali al blocco (serve alla distanza di visibilità)
  for (let i = 0; i < ch.pos.length; i += 3) { ch.pos[i] = +(ch.pos[i] - cx0).toFixed(4); ch.pos[i + 2] = +(ch.pos[i + 2] - cz0).toFixed(4); }
  const r = writeGLB(path.join(ROOT, 'city', key + '.glb'), [{ name: key, ...ch, translation: [cx0, 0, cz0] }]); totalFaces += r.faces; chunkList.push(key); }

/* ---------- modelli dinamici ---------- */
const exportModel = (name, vox, S, opts = {}) => { const m = meshVox(vox, S, opts); writeGLB(path.join(ROOT, 'models', name + '.glb'), [{ name, pos: m.pos, col: m.col, glow: m.glow }]);
  if (opts.lod) { const l = meshVox(downsample(vox, 2), S * 2, { noise: false }); writeGLB(path.join(ROOT, 'models', name + '_lod.glb'), [{ name: name + '_lod', pos: l.pos, col: l.col, glow: l.glow }]); }   // versione da lontano
  return m; };
const LOOKS = {
  marc: { shirt: 0xe8524a, pants: 0x2f3a55, hair: 0x4f3322, backpack: 0x3b5a8a },
  danny: { shirt: 0xffffff, jacket: 0x2b2b30, pants: 0x26262c, hair: 0x16151a, beard: 0x16151a, skin: 0xd39a73 },
  rosie: { shirt: 0xc8463a, pants: 0x2b2b30, hair: 0x9c5a2a, long: true },
  courier: { shirt: 0x26262c, pants: 0x1b1c20, hood: 0x26262c, hair: 0x16151a, shoes: 0x2b2b30 },
  thug: { shirt: 0x111114, jacket: 0x111114, pants: 0x1b1c20, hair: 0x16151a, cap: 0x26262c, beard: 0x2e221b, skin: 0xa66d4b, shoes: 0x1b1c20 },
  cop: { shirt: 0x34508c, pants: 0x26365e, hair: 0x2e221b, cap: 0x26365e, shoes: 0x1b1c20, skin: 0xeab894, badge: true },   // come il disegno: camicia blu, berretto e pantaloni blu scuro
  walker1: { shirt: 0x4fbfa8, pants: 0x3f5f8f, cap: 0x2f6fd6 }, walker2: { shirt: 0xf4c542, pants: 0x2f3440, long: true, hair: 0x9c5a2a },
  walker3: { shirt: 0xffffff, jacket: 0x3b3e45, pants: 0x34373d, hair: 0x16151a }, walker4: { shirt: 0xb58be0, pants: 0x8a6a4a, skin: 0xa66d4b, hair: 0x16151a },
};
for (const [n, o] of Object.entries(LOOKS)) { const p = MD.person(o); exportModel(`person_${n}_body`, p.body, MD.SP, { lod: true }); exportModel(`person_${n}_leg`, p.leg, MD.SP, { lod: true }); exportModel(`person_${n}_arm`, p.arm, MD.SP, { lod: true }); }
const CARS = { sedan_red: [0xe8302a, {}], sedan_teal: [0x22c6a6, {}], sport_red: [0xff7a12, { sport: true }], taxi: [0xffc21a, { taxi: true }], police: [0xf4f4f6, { police: true }], suv_black: [0x2a2d38, { suv: true }], sedan_white: [0xf2eee4, {}], sedan_dark: [0x2f62d8, {}] };
const TRUCKS = { van_white: [0xf0ebdd, { type: 'van' }], pickup_cream: [0xf2e8cc, { type: 'pickup' }], jeep_red: [0xc8402a, { type: 'jeep' }], police_van: [0x1e2028, { type: 'van', police: true }] };
const carMeta = {};
for (const [n, [c, o]] of [...Object.entries(CARS), ...Object.entries(TRUCKS)]) { const cm = o.type ? MD.truck(c, o) : MD.car(c, o); exportModel(`car_${n}`, cm.v, MD.SP, { lod: true, noise: false }); carMeta[n] = { L: cm.L * MD.SP, W: cm.W * MD.SP, wheelX: cm.wheelX.map(x => x * MD.SP), R: cm.R * MD.SP, roofY: cm.roofY, wheel: cm.R > 11 ? 'wheel_big' : 'wheel' }; }
for (const [n, c, t] of [['seaplane_A', 0xf4f4f0, 0xe8302a], ['seaplane_B', 0xf2e05a, 0x2f5f9e], ['seaplane_C', 0x8fd0e8, 0xf28a2a]]) exportModel(n, MD.seaplane(c, t), MD.SB, { lod: true, noise: false });
exportModel('wheel', MD.wheel(11), MD.SP, { lod: true, noise: false }); exportModel('wheel_big', MD.wheel(12), MD.SP, { lod: true, noise: false });
for (let i = 0; i < 3; i++) { const t = MD.trainCar(i === 2, i); exportModel(`train_car_${i}`, t.v, MD.SP, { inside: t.inside }); }
{ const v = new Vox(); v.box(0, 0, 0, 7, 5, 5, (x, y, z) => tint(0xb5834a, 0.9 + hash(x, y, z) * 0.15)); v.box(3, 0, 0, 4, 5, 5, 0xe8dcb0); v.box(0, 4, 2, 7, 5, 3, 0xe8dcb0); exportModel('package', upsample(v, 2), MD.SP); }
{ const v = new Vox(); v.box(0, 0, 0, 6, 14, 6, 0x3f9a4a); v.box(-1, 14, -1, 7, 15, 7, 0x2f7a3a); exportModel('bin', upsample(v, 2), MD.SP); }

/* ---------- insegne tradotte ---------- */
const SIGN_TEXT = { bar: { it: 'BAR', en: 'BAR', col: 0xff4fd8, bg: 0x1a0f1e }, fruit: { it: 'FRUTTA', en: 'FRUIT', col: 0x9ef07a, bg: 0x1d2a1a },
  hotel: { it: 'HOTEL', en: 'HOTEL', col: 0xff5a4a, bg: 0x1a1010 }, police: { it: 'POLIZIA', en: 'POLICE', col: 0xffffff, bg: 0x2453b0 },
  hospital: { it: 'OSPEDALE', en: 'HOSPITAL', col: 0xffffff, bg: 0xe8302a }, station: { it: 'STAZIONE', en: 'STATION', col: 0xffffff, bg: 0x2f6fd6 },
  gas: { it: 'BENZINA', en: 'GAS', col: 0xffffff, bg: 0xd8343a }, exit: { it: 'USCITA', en: 'EXIT', col: 0x7dff9a, bg: 0x0f3a1c } };
for (const s of signs) { const T = SIGN_TEXT[s.key]; for (const lang of ['it', 'en']) { const sc = s.scale ?? 1; exportModel(`../signs/${s.key}_${lang}`, MD.signBoard(T[lang], T.col, T.bg, !!s.vertical, sc), 0.0625); } }

fs.writeFileSync(path.join(ROOT, 'city', 'city.json'), JSON.stringify({ chunks: chunkList, colliders, lights, signs, markers, trafficLights: tls, props, cars: carMeta,
  roads: { x: RX, z: RZ, halfWidth: HALF_W, walk: WALK, ext: EXT, ground: G } }, null, 1));
console.log(`città: ${instances.length} modelli, ${chunks.size} blocchi, ${totalFaces} facce, ${colliders.length} collisioni, ${lights.length} luci, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
