// Interni in stile voxel: mobili a cubetti (stesso motore di case e personaggi) e disposizione delle stanze.
//   godot/assets/interiors/<modello>.glb   un file per mobile (origine: centro in pianta, base a terra, davanti = +z)
//   godot/assets/interiors/interiors.json  stanze (casa, ufficio, bar × 3 varianti): mobili, posti dove sedersi, schermi, uscita
// Uso: node tools/vox/interiors.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Vox, meshVox, writeGLB, tint, hash, setSeed, rnd } from './engine.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../godot/assets/interiors');
fs.mkdirSync(OUT, { recursive: true });
setSeed(5);
const F = 1 / 16;                       // cubetto dei mobili: 6,25 cm (come i personaggi)
const SH = 0.125;                       // cubetto di pavimento e pareti: 12,5 cm (come le case)

// scatola in metri → cubetti (x0..x1 esclusi gli estremi superiori); c = colore o funzione (X, Y, Z) → colore
function B(v, S, x0, y0, z0, x1, y1, z1, c, e = false) {
  const X0 = Math.round(x0 / S), X1 = Math.round(x1 / S), Y0 = Math.round(y0 / S), Y1 = Math.round(y1 / S), Z0 = Math.round(z0 / S), Z1 = Math.round(z1 / S);
  for (let x = X0; x < Math.max(X1, X0 + 1); x++) for (let y = Y0; y < Math.max(Y1, Y0 + 1); y++) for (let z = Z0; z < Math.max(Z1, Z0 + 1); z++) v.set(x, y, z, typeof c === 'function' ? c(x, y, z) : c, e);
}
const b = (v, ...a) => B(v, F, ...a);

/* ============================== MOBILI ============================== */
const MODELS = {}, BOXES = {};
function model(name, build) {
  if (MODELS[name]) return name;
  const v = new Vox(); build(v); const m = meshVox(v, F, { nb: 1 });
  writeGLB(path.join(OUT, name + '.glb'), [{ name, pos: m.pos, col: m.col, glow: m.glow }]);
  MODELS[name] = true; BOXES[name] = [...m.min, ...m.max].map(n => +n.toFixed(3)); return name;
}
const hex = c => c.toString(16).padStart(6, '0');
const WOOD = 0x8a5a3a, WOOD_D = 0x5e3c28, WOOD_L = 0xc49a6c, METAL = 0x9aa0aa, DARK = 0x2b2b30, BLACK = 0x1b1c22, WHITE = 0xf2f2ee;

function sofa(len, col) {
  return model(`sofa_${hex(col)}_${len}`, v => {
    const h = len / 2, d = tint(col, 0.8);
    b(v, -h, 0, -0.42, h, 0.12, 0.42, DARK);                                            // piedini e telaio
    b(v, -h, 0.12, -0.42, h, 0.25, 0.42, d);
    const n = Math.max(1, Math.round((len - 0.36) / 0.7)), cw = (len - 0.36) / n;
    for (let k = 0; k < n; k++) b(v, -h + 0.18 + k * cw + 0.01, 0.25, -0.2, -h + 0.18 + (k + 1) * cw - 0.01, 0.45, 0.42, col);   // cuscini della seduta
    b(v, -h, 0.25, -0.42, h, 0.88, -0.2, d);                                            // schienale
    for (let k = 0; k < n; k++) b(v, -h + 0.2 + k * cw + 0.02, 0.45, -0.22, -h + 0.18 + (k + 1) * cw - 0.03, 0.82, -0.12, col);
    for (const s of [-1, 1]) b(v, s < 0 ? -h : h - 0.18, 0.25, -0.42, s < 0 ? -h + 0.18 : h, 0.62, 0.42, d);   // braccioli
    b(v, -h + 0.25, 0.45, -0.12, -h + 0.6, 0.7, 0.0, 0xe8c070); b(v, h - 0.6, 0.45, -0.12, h - 0.25, 0.68, 0.0, 0xd88a6a);   // cuscinetti
  });
}
function armchair(col) { return model(`armchair_${hex(col)}`, v => {
  const d = tint(col, 0.8);
  b(v, -0.48, 0, -0.42, 0.48, 0.12, 0.42, DARK); b(v, -0.48, 0.12, -0.42, 0.48, 0.25, 0.42, d);
  b(v, -0.3, 0.25, -0.2, 0.3, 0.45, 0.42, col); b(v, -0.48, 0.25, -0.42, 0.48, 0.9, -0.2, d);
  for (const s of [-1, 1]) b(v, s < 0 ? -0.48 : 0.3, 0.25, -0.42, s < 0 ? -0.3 : 0.48, 0.62, 0.42, d);
}); }
function chair(col, legs = DARK) { return model(`chair_${hex(col)}_${hex(legs)}`, v => {
  for (const [x, z] of [[-0.2, -0.2], [0.14, -0.2], [-0.2, 0.14], [0.14, 0.14]]) b(v, x, 0, z, x + 0.06, 0.44, z + 0.06, legs);
  b(v, -0.23, 0.44, -0.23, 0.23, 0.5, 0.23, col);
  b(v, -0.23, 0.5, -0.23, 0.23, 0.98, -0.17, col); b(v, -0.17, 0.62, -0.24, 0.17, 0.88, -0.17, tint(col, 0.85));
}); }
function stool(col) { return model(`stool_${hex(col)}`, v => {
  b(v, -0.04, 0, -0.04, 0.04, 0.72, 0.04, METAL); b(v, -0.16, 0, -0.16, 0.16, 0.04, 0.16, METAL);
  b(v, -0.14, 0.28, -0.14, 0.14, 0.31, 0.14, METAL);
  b(v, -0.18, 0.72, -0.12, 0.18, 0.79, 0.12, col); b(v, -0.12, 0.72, -0.18, 0.12, 0.79, 0.18, col);
}); }
function officeChair(col) { return model(`officechair_${hex(col)}`, v => {
  b(v, -0.3, 0, -0.04, 0.3, 0.06, 0.04, BLACK); b(v, -0.04, 0, -0.3, 0.04, 0.06, 0.3, BLACK);
  b(v, -0.04, 0.06, -0.04, 0.04, 0.42, 0.04, METAL);
  b(v, -0.26, 0.42, -0.24, 0.26, 0.52, 0.26, col);
  b(v, -0.03, 0.52, -0.26, 0.03, 0.6, -0.2, METAL); b(v, -0.24, 0.6, -0.28, 0.24, 1.08, -0.2, col);
  for (const s of [-1, 1]) b(v, s * 0.26 - 0.03, 0.52, -0.1, s * 0.26 + 0.03, 0.68, 0.16, BLACK);
}); }
function tableRect(w, d, top = WOOD, legs = WOOD_D, h = 0.76) { return model(`table_${w}x${d}_${hex(top)}_${h}`, v => {
  b(v, -w / 2, h - 0.06, -d / 2, w / 2, h, d / 2, top); b(v, -w / 2 + 0.02, h - 0.07, -d / 2 + 0.02, w / 2 - 0.02, h - 0.06, d / 2 - 0.02, tint(top, 0.8));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(v, sx * (w / 2 - 0.1) - 0.03, 0, sz * (d / 2 - 0.1) - 0.03, sx * (w / 2 - 0.1) + 0.03, h - 0.06, sz * (d / 2 - 0.1) + 0.03, legs);
}); }
function tableRound(dia, top = WOOD_L) { return model(`tround_${dia}_${hex(top)}`, v => {
  const R = dia / 2 / F; for (let x = -Math.ceil(R); x <= R; x++) for (let z = -Math.ceil(R); z <= R; z++) if (Math.hypot(x + 0.5, z + 0.5) < R) { v.set(x, 11, z, top); }
  b(v, -0.04, 0, -0.04, 0.04, 0.7, 0.04, DARK); b(v, -0.22, 0, -0.22, 0.22, 0.04, 0.22, DARK);
  b(v, -0.06, 0.74, 0.0, 0.02, 0.82, 0.08, 0xf2f2ee); b(v, 0.1, 0.74, -0.12, 0.16, 0.86, -0.06, 0xd8a03a);   // tazza e bicchiere
}); }
function coffeeTable(col = WOOD_D) { return model(`ctable_${hex(col)}`, v => {
  b(v, -0.6, 0.34, -0.32, 0.6, 0.4, 0.32, col); b(v, -0.56, 0.06, -0.28, 0.56, 0.1, 0.28, tint(col, 0.85));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(v, sx * 0.54 - 0.03, 0, sz * 0.26 - 0.03, sx * 0.54 + 0.03, 0.34, sz * 0.26 + 0.03, col);
  b(v, -0.3, 0.4, -0.1, 0.0, 0.43, 0.12, 0xc84a3a); b(v, 0.15, 0.4, -0.05, 0.3, 0.46, 0.1, 0x4a8ad0);         // riviste e telecomando
}); }
function desk(top = WHITE) { return model(`desk_${hex(top)}`, v => {
  b(v, -0.8, 0.72, -0.38, 0.8, 0.76, 0.38, top);
  for (const s of [-1, 1]) b(v, s * 0.78 - 0.02, 0, -0.36, s * 0.78 + 0.02, 0.72, 0.36, METAL);
  b(v, 0.36, 0.3, -0.36, 0.76, 0.72, 0.3, tint(top, 0.85)); b(v, 0.38, 0.5, 0.3, 0.74, 0.52, 0.31, METAL);   // cassettiera
  b(v, -0.04, 0.76, -0.26, 0.04, 0.86, -0.2, DARK); b(v, -0.14, 0.76, -0.3, 0.14, 0.78, -0.16, DARK);       // piede del monitor
  b(v, -0.3, 0.84, -0.26, 0.3, 1.22, -0.2, BLACK);                                                          // monitor (lo schermo lo accende il gioco)
  b(v, -0.24, 0.76, 0.02, 0.2, 0.785, 0.16, 0x3a3d44); b(v, 0.28, 0.76, 0.06, 0.34, 0.79, 0.14, 0x3a3d44);   // tastiera e mouse
  b(v, -0.62, 0.76, -0.2, -0.54, 0.86, -0.12, 0xe8302a); b(v, -0.7, 0.76, 0.05, -0.46, 0.78, 0.25, 0xf4f4f0); // tazza e fogli
}); }
function tvUnit(w, col = WOOD_D) { return model(`tvunit_${w}_${hex(col)}`, v => {
  b(v, -w / 2, 0, -0.22, w / 2, 0.48, 0.22, col);
  for (let k = 0; k < 3; k++) b(v, -w / 2 + 0.06 + k * (w - 0.12) / 3, 0.08, 0.22, -w / 2 + (k + 1) * (w - 0.12) / 3, 0.4, 0.23, tint(col, 0.8));
  b(v, -0.15, 0.48, -0.14, 0.15, 0.52, 0.04, BLACK); b(v, -0.03, 0.52, -0.1, 0.03, 0.62, -0.04, BLACK);
  b(v, -0.66, 0.62, -0.12, 0.66, 1.38, -0.04, BLACK);                                                       // televisore
  b(v, -0.5, 0.48, 0.05, -0.3, 0.56, 0.18, 0x3a3d44);                                                      // decoder
}); }
function tvWall() { return model('tvwall', v => { b(v, -0.66, 0, -0.06, 0.66, 0.76, 0.0, BLACK); }); }
function stereo() { return model('stereo', v => {
  b(v, -0.3, 0, -0.2, 0.3, 0.82, 0.2, WOOD_D);
  for (const [y, c] of [[0.1, DARK], [0.32, 0x3a3d44], [0.54, DARK]]) { b(v, -0.27, y, 0.2, 0.27, y + 0.16, 0.21, c); b(v, -0.1, y + 0.06, 0.21, 0.08, y + 0.1, 0.22, 0x7dffd0, true); }
  b(v, -0.2, 0.82, -0.15, 0.2, 0.86, 0.15, METAL); b(v, -0.14, 0.86, -0.14, 0.14, 0.87, 0.14, BLACK);         // giradischi
  for (const s of [-1, 1]) { const x = s * 0.62; b(v, x - 0.16, 0, -0.16, x + 0.16, 1.0, 0.16, BLACK);
    for (const [y, r] of [[0.28, 0.1], [0.68, 0.06]]) b(v, x - r, y - r, 0.16, x + r, y + r, 0.17, 0x4a4d58); }
}); }
function bookshelf(col = WOOD) { return model(`books_${hex(col)}`, v => {
  b(v, -0.5, 0, -0.17, 0.5, 2.0, -0.13, tint(col, 0.8));
  for (const s of [-1, 1]) b(v, s * 0.5 - (s > 0 ? 0.04 : 0), 0, -0.17, s * 0.5 + (s < 0 ? 0.04 : 0), 2.0, 0.17, col);
  for (let k = 0; k < 5; k++) { const y = 0.04 + k * 0.4; b(v, -0.5, y - 0.04, -0.17, 0.5, y, 0.17, col);
    for (let x = -0.44; x < 0.42;) { const w = 0.04 + Math.floor(hash(k, Math.round(x * 100), 3) * 3) * 0.02, h = 0.22 + hash(k, Math.round(x * 100), 4) * 0.1;
      if (hash(k, Math.round(x * 100), 5) > 0.12) b(v, x, y, -0.12, x + w, y + h, 0.12, [0xc84a3a, 0x2f5f9e, 0x3f7a4a, 0xe8c070, 0x7a3f7a, 0xf2f2ee, 0x2a2b33][Math.floor(hash(k, Math.round(x * 100), 6) * 7)]);
      x += w + 0.01; } }
}); }
function wardrobe(col = WOOD_L) { return model(`wardrobe_${hex(col)}`, v => {
  b(v, -0.7, 0, -0.3, 0.7, 2.1, 0.3, col); b(v, -0.01, 0.05, 0.3, 0.01, 2.05, 0.31, tint(col, 0.75));
  for (const s of [-1, 1]) b(v, s * 0.08 - 0.015, 0.95, 0.3, s * 0.08 + 0.015, 1.2, 0.33, METAL);
  b(v, -0.7, 2.05, -0.3, 0.7, 2.1, 0.32, tint(col, 0.85));
}); }
function bed(cover) { return model(`bed_${hex(cover)}`, v => {
  b(v, -0.82, 0, -1.05, 0.82, 0.25, 1.05, WOOD_D); b(v, -0.8, 0.25, -1.0, 0.8, 0.45, 1.02, WHITE);
  b(v, -0.82, 0.45, -0.35, 0.82, 0.52, 1.04, cover); b(v, -0.82, 0.25, 1.0, 0.82, 0.48, 1.05, cover);
  for (let x = -0.8; x < 0.8; x += 0.2) b(v, x, 0.52, -0.35, x + 0.1, 0.53, 1.04, tint(cover, 0.88));
  for (const s of [-1, 1]) b(v, s * 0.4 - 0.32, 0.45, -0.95, s * 0.4 + 0.32, 0.6, -0.55, 0xfafaf6);          // cuscini
  b(v, -0.84, 0, -1.12, 0.84, 1.05, -1.02, WOOD);                                                           // testiera
}); }
function nightstand() { return model('nightstand', v => {
  b(v, -0.24, 0, -0.2, 0.24, 0.5, 0.2, WOOD); b(v, -0.2, 0.25, 0.2, 0.2, 0.27, 0.21, WOOD_D);
  b(v, -0.06, 0.5, -0.06, 0.06, 0.54, 0.06, METAL); b(v, -0.02, 0.54, -0.02, 0.02, 0.72, 0.02, METAL); b(v, -0.12, 0.72, -0.12, 0.12, 0.9, 0.12, 0xffe2a0, true);
}); }
function kitchen(len, col) { return model(`kitchen_${len}_${hex(col)}`, v => {
  const h = len / 2;
  b(v, -h, 0, -0.3, h, 0.1, 0.26, DARK); b(v, -h, 0.1, -0.3, h, 0.86, 0.3, col);
  for (let x = -h; x < h - 0.1; x += 0.6) { b(v, x + 0.02, 0.14, 0.3, x + 0.58, 0.82, 0.31, tint(col, 0.9)); b(v, x + 0.26, 0.7, 0.31, x + 0.34, 0.73, 0.34, METAL); }
  b(v, -h, 0.86, -0.32, h, 0.92, 0.32, 0xd8d4cc);                                                          // piano di lavoro
  b(v, -h + 0.5, 0.88, -0.2, -h + 1.1, 0.92, 0.18, METAL); b(v, -h + 0.76, 0.92, -0.28, -h + 0.82, 1.15, -0.22, METAL);   // lavello e rubinetto
  b(v, h - 1.2, 0.92, -0.24, h - 0.5, 0.93, 0.24, BLACK);                                                   // piano cottura
  for (const [x, z] of [[-1.05, -0.12], [-0.7, -0.12], [-1.05, 0.12], [-0.7, 0.12]]) b(v, h + x - 0.06, 0.93, z - 0.06, h + x + 0.06, 0.94, z + 0.06, 0x5a5d66);
  b(v, -h, 1.45, -0.3, h, 2.15, 0.02, col); for (let x = -h; x < h - 0.1; x += 0.6) b(v, x + 0.02, 1.48, 0.02, x + 0.58, 2.12, 0.03, tint(col, 0.9));   // pensili
  b(v, -h + 1.6, 0.92, -0.25, -h + 1.9, 1.2, 0.0, 0xc8463a); b(v, -h + 2.2, 0.92, -0.2, -h + 2.32, 1.1, -0.08, 0x3f7a4a);   // pentola e bottiglia
}); }
function fridge() { return model('fridge', v => {
  b(v, -0.35, 0, -0.35, 0.35, 1.85, 0.32, 0xe8eaee); b(v, -0.35, 1.25, 0.32, 0.35, 1.27, 0.33, 0xb8bcc6);
  for (const [y0, y1] of [[0.6, 1.1], [1.35, 1.7]]) b(v, 0.24, y0, 0.32, 0.28, y1, 0.36, METAL);
  b(v, -0.2, 1.4, 0.32, -0.08, 1.52, 0.33, 0xe8302a); b(v, -0.05, 1.45, 0.32, 0.05, 1.55, 0.33, 0x2f9a4a);   // calamite
}); }
function plant(big = 1) { return model(`plant_${big}`, v => {
  b(v, -0.2, 0, -0.2, 0.2, 0.4, 0.2, 0xb8643a); b(v, -0.22, 0.36, -0.22, 0.22, 0.42, 0.22, 0xa05432); b(v, -0.17, 0.4, -0.17, 0.17, 0.42, 0.17, 0x4a3426);
  for (let i = 0; i < 120 * big; i++) { const a = hash(i, 1, 9) * 6.28, r = hash(i, 2, 9) * 0.38 * big, y = 0.45 + hash(i, 3, 9) * 0.85 * big;
    const x = Math.round(Math.cos(a) * r * (1 - (y - 0.45) / (1.5 * big)) / F), z = Math.round(Math.sin(a) * r * (1 - (y - 0.45) / (1.5 * big)) / F);
    v.set(x, Math.round(y / F), z, hash(i, 4, 9) < 0.5 ? 0x3f8a3a : 0x5aa848); }
  b(v, -0.02, 0.42, -0.02, 0.02, 0.9 * big, 0.02, 0x4a6a2a);
}); }
function floorLamp() { return model('floorlamp', v => {
  b(v, -0.16, 0, -0.16, 0.16, 0.04, 0.16, BLACK); b(v, -0.02, 0.04, -0.02, 0.02, 1.5, 0.02, METAL);
  b(v, -0.2, 1.45, -0.2, 0.2, 1.75, 0.2, 0xfff0c0, true);
}); }
function rug(w, d, c1, c2) { return model(`rug_${w}x${d}_${hex(c1)}`, v => {
  b(v, -w / 2, 0, -d / 2, w / 2, 0.02, d / 2, (x, y, z) => { const ex = Math.min(x - Math.round(-w / 2 / F), Math.round(w / 2 / F) - 1 - x), ez = Math.min(z - Math.round(-d / 2 / F), Math.round(d / 2 / F) - 1 - z), e = Math.min(ex, ez);
    return e < 2 ? c2 : e < 4 ? c1 : ((Math.floor(x / 4) + Math.floor(z / 4)) % 2 ? c1 : tint(c1, 0.92)); });
}); }
function copier() { return model('copier', v => {
  b(v, -0.45, 0, -0.32, 0.45, 0.06, 0.32, BLACK); b(v, -0.45, 0.06, -0.32, 0.45, 0.82, 0.32, 0xe4e4de);
  for (const y of [0.16, 0.36, 0.56]) b(v, -0.42, y, 0.32, 0.42, y + 0.16, 0.33, 0xcfcfc8);
  b(v, -0.45, 0.82, -0.32, 0.45, 0.98, 0.32, 0xd0d0ca); b(v, -0.4, 0.98, -0.28, 0.3, 1.02, 0.26, 0x5a5d66);   // coperchio
  b(v, 0.3, 0.98, -0.1, 0.44, 1.04, 0.3, 0x3a3d44); b(v, 0.33, 1.04, 0.05, 0.36, 1.05, 0.08, 0x5aff8a, true); b(v, 0.38, 1.04, 0.05, 0.41, 1.05, 0.08, 0xffb030, true);
  b(v, 0.45, 0.6, -0.2, 0.7, 0.64, 0.2, 0xb8b8b2); b(v, 0.47, 0.64, -0.15, 0.66, 0.66, 0.15, WHITE);           // vassoio dei fogli
}); }
function waterCooler() { return model('cooler', v => {
  b(v, -0.17, 0, -0.17, 0.17, 0.95, 0.17, 0xf0f0ec); b(v, -0.05, 0.6, 0.17, 0.05, 0.7, 0.2, 0x2f6fd6);
  b(v, -0.14, 0.95, -0.14, 0.14, 1.38, 0.14, 0x8ec8f0); b(v, -0.08, 1.38, -0.08, 0.08, 1.44, 0.08, 0x2f6fd6);
}); }
function coffeeBar() { return model('coffeebar', v => {
  b(v, -0.45, 0, -0.27, 0.45, 0.9, 0.27, WOOD_L); b(v, -0.45, 0.9, -0.28, 0.45, 0.94, 0.28, 0x3a3d44);
  b(v, -0.3, 0.94, -0.2, 0.05, 1.36, 0.12, BLACK); b(v, -0.2, 1.2, 0.12, -0.05, 1.24, 0.13, 0xff4040, true); b(v, -0.18, 0.94, 0.0, -0.08, 1.02, 0.1, WHITE);
  for (let k = 0; k < 3; k++) b(v, 0.15 + k * 0.08, 0.94, -0.1, 0.21 + k * 0.08, 1.02, -0.04, WHITE);
}); }
function whiteboard() { return model('whiteboard', v => {
  b(v, -0.92, 0, -0.04, 0.92, 1.12, 0.0, 0xb8bcc6); b(v, -0.88, 0.04, 0.0, 0.88, 1.08, 0.01, 0xfafaf8);
  for (const [x0, y, x1, c] of [[-0.7, 0.85, 0.1, 0x2f5f9e], [-0.7, 0.7, -0.1, 0x2f5f9e], [-0.7, 0.55, 0.3, 0xe8302a], [0.3, 0.3, 0.7, 0x3f9a4a]]) b(v, x0, y, 0.01, x1, y + 0.04, 0.02, c);
  b(v, 0.35, 0.5, 0.01, 0.39, 0.9, 0.02, 0x3f9a4a); b(v, 0.5, 0.5, 0.01, 0.54, 0.75, 0.02, 0x3f9a4a); b(v, 0.65, 0.5, 0.01, 0.69, 0.62, 0.02, 0x3f9a4a);
}); }
function picture(col) { return model(`picture_${hex(col)}`, v => {
  b(v, -0.4, 0, -0.04, 0.4, 0.56, 0.0, WOOD_D); b(v, -0.34, 0.06, 0.0, 0.34, 0.5, 0.01, (x, y) => y < 4 ? tint(col, 0.7) : y < 6 ? col : 0x9ac8e8);
  b(v, 0.05, 0.2, 0.01, 0.15, 0.3, 0.02, 0xffe14a);
}); }
function barCounter(len) { return model(`barcounter_${len}`, v => {
  const h = len / 2;
  b(v, -h, 0, -0.35, h, 1.04, 0.3, 0x6a3e28);
  for (let x = -h; x < h - 0.1; x += 0.5) b(v, x + 0.03, 0.1, 0.3, x + 0.47, 0.98, 0.32, 0x7e4a30);
  b(v, -h - 0.05, 1.04, -0.4, h + 0.05, 1.12, 0.4, 0x3b2418); b(v, -h, 0.18, 0.42, h, 0.22, 0.46, 0xc8a040);   // piano e poggiapiedi
  for (const x of [-0.6, -0.4, -0.2]) { b(v, x - 0.03, 1.12, -0.25, x + 0.03, 1.42, -0.2, METAL); b(v, x - 0.04, 1.36, -0.23, x + 0.04, 1.46, -0.15, 0xc8a040); }   // spine della birra
  b(v, 0.6, 1.12, -0.2, 0.68, 1.26, -0.12, 0xe8c070); b(v, 0.9, 1.12, 0.0, 0.98, 1.22, 0.08, 0xf2f2ee);
}); }
function bottleShelf(len) { return model(`bottles_${len}`, v => {
  const h = len / 2;
  b(v, -h, 0, -0.2, h, 0.9, 0.2, 0x5a3424); b(v, -h, 0.9, -0.2, h, 2.4, -0.16, 0x3b2418); b(v, -h + 0.1, 1.0, -0.16, h - 0.1, 1.5, -0.15, 0xb8d8e8);   // mobile basso, fondo, specchio
  for (const y of [1.55, 2.0]) { b(v, -h, y - 0.04, -0.2, h, y, 0.08, 0x6a3e28);
    for (let x = -h + 0.08; x < h - 0.1; x += 0.12) { const c = [0x3f7a4a, 0x8a4a2e, 0xd8c070, 0x6aa8c8, 0xc84a3a, 0xf2f2ee][Math.floor(hash(Math.round(x * 50), Math.round(y * 10), 2) * 6)], hh = 0.22 + hash(Math.round(x * 50), 1, Math.round(y * 10)) * 0.12;
      b(v, x, y, -0.1, x + 0.07, y + hh, -0.03, c); b(v, x + 0.02, y + hh, -0.08, x + 0.05, y + hh + 0.08, -0.05, c); } }
  for (let x = -h + 0.1; x < h - 0.1; x += 0.15) b(v, x, 0.9, -0.05, x + 0.08, 1.0, 0.05, 0xe8f0f4);           // bicchieri
}); }
function jukebox() { return model('jukebox', v => {
  b(v, -0.4, 0, -0.3, 0.4, 1.2, 0.3, 0x8a2a2a);
  for (let y = 1.2; y < 1.5; y += F) { const w = Math.sqrt(Math.max(0, 0.16 - (y - 1.1) ** 2)); b(v, -w, y, -0.3, w, y + F, 0.3, 0x8a2a2a); }
  b(v, -0.3, 0.55, 0.3, 0.3, 1.1, 0.31, 0x1b1c22); b(v, -0.26, 0.6, 0.31, 0.26, 1.05, 0.32, 0xffd23a, true);   // vetrina luminosa
  for (const s of [-1, 1]) b(v, s * 0.36 - 0.03, 0.1, 0.3, s * 0.36 + 0.03, 1.3, 0.31, s < 0 ? 0x4ad0ff : 0xff4ad8, true);
  b(v, -0.25, 0.15, 0.3, 0.25, 0.45, 0.31, 0x3a3d44);
}); }
function reception(len) { return model(`reception_${len}`, v => {
  const h = len / 2; b(v, -h, 0, -0.3, h, 1.05, 0.3, 0xe8e4da); b(v, -h, 0.2, 0.3, h, 1.0, 0.31, 0x2f5f9e); b(v, -h - 0.05, 1.05, -0.35, h + 0.05, 1.1, 0.35, WHITE);
  b(v, -0.3, 1.1, -0.2, 0.3, 1.45, -0.15, BLACK); b(v, 0.5, 1.1, 0.0, 0.62, 1.2, 0.1, 0xe8302a);
}); }

/* ============================== STANZE (pavimento e pareti) ============================== */
const WALL_H = 2.75, LOW = 0.5, WT = 0.25;
function shell(name, W, D, o) {
  const v = new Vox(), s = (...a) => B(v, SH, ...a), hw = W / 2, hd = D / 2;
  const floorCol = (x, z) => { const mx = (x + 0.5) * SH, mz = (z + 0.5) * SH;
    for (const zn of o.zones || []) if (mx > zn[0] && mx < zn[2] && mz > zn[1] && mz < zn[3]) return pattern(zn[4], x, z);
    return pattern(o.floor, x, z); };
  s(-hw - WT, -SH, -hd - WT, hw + WT, 0, hd + WT, (x, y, z) => floorCol(x, z));
  const wallC = (y, c) => y === 0 ? tint(c, 0.7) : y === Math.round(WALL_H / SH) - 1 ? tint(c, 1.08) : c;
  // fondo (-z) e sinistra (-x): pareti alte con finestre
  s(-hw - WT, 0, -hd - WT, hw + WT, WALL_H, -hd, (x, y, z) => wallC(y, o.wallBack ?? o.wall));
  s(-hw - WT, 0, -hd - WT, -hw, WALL_H, hd + WT, (x, y, z) => wallC(y, o.wall));
  for (const wx of o.winBack || []) { s(wx - 0.7, 0.95, -hd - WT, wx + 0.7, 2.15, -hd, 0x9ec8e0); s(wx - 0.75, 0.9, -hd - 0.05, wx + 0.75, 0.95, -hd + 0.08, 0xf4f1ea);
    s(wx - 0.02, 0.95, -hd - WT, wx + 0.02, 2.15, -hd + 0.01, 0xf4f1ea); }
  for (const wz of o.winLeft || []) { s(-hw - WT, 0.95, wz - 0.7, -hw, 2.15, wz + 0.7, 0x9ec8e0); s(-hw - 0.05, 0.9, wz - 0.75, -hw + 0.08, 0.95, wz + 0.75, 0xf4f1ea);
    s(-hw - WT, 0.95, wz - 0.02, -hw + 0.01, 2.15, wz + 0.02, 0xf4f1ea); }
  // davanti (+z) e destra (+x): pareti tagliate basse per vedere dentro; nella parete davanti la porta
  s(hw, 0, -hd - WT, hw + WT, LOW, hd + WT, (x, y, z) => wallC(y, o.wall));
  s(-hw - WT, 0, hd, hw + WT, LOW, hd + WT, (x, y, z) => wallC(y, o.wall));
  v.clear(Math.round((o.doorX - 0.6) / SH), 0, Math.round(hd / SH), Math.round((o.doorX + 0.6) / SH), 8, Math.round((hd + WT) / SH));
  s(o.doorX - 0.6, -SH, hd, o.doorX + 0.6, 0, hd + WT, 0x8a7a6a); s(o.doorX - 0.6, -SH, hd + WT, o.doorX + 0.6, 0, hd + WT + 0.5, 0xc8463a);   // soglia e zerbino
  for (const p of o.parts || []) s(p[0], 0, p[1], p[2], p[4] ?? 1.1, p[3], (x, y, z) => wallC(y, p[5] ?? o.wall));   // tramezzi bassi
  const m = meshVox(v, SH, { nb: 1 });
  writeGLB(path.join(OUT, name + '.glb'), [{ name, pos: m.pos, col: m.col, glow: m.glow }]);
  return name;
}
function pattern(p, x, z) {
  const [kind, c1, c2] = p;
  if (kind === 'parquet') { const row = Math.floor(z / 2), off = (row * 5) % 8; return (Math.floor((x + off) / 8) + row) % 2 ? c1 : c2; }
  if (kind === 'tiles') return (Math.floor(x / 4) + Math.floor(z / 4)) % 2 ? c1 : c2;
  if (kind === 'carpet') return hash(x >> 1, 3, z >> 1) < 0.5 ? c1 : c2;
  if (kind === 'check') return (Math.floor(x / 3) + Math.floor(z / 3)) % 2 ? c1 : c2;
  return c1;
}

/* ============================== DISPOSIZIONE ============================== */
// ogni stanza: W × D metri, centro in (0, 0), pavimento a y = 0; porta nella parete davanti (+z, verso la telecamera)
const rooms = {};
function room(key, W, D, doorX, sh, fill) {
  const R = { W, D, shell: sh, items: [], spots: [], screens: [], lights: [], people: [], exit: { x: doorX, z: D / 2 - 0.7 } };
  const L = (x, z, r, lx, lz) => [x + lx * Math.cos(r) + lz * Math.sin(r), z - lx * Math.sin(r) + lz * Math.cos(r)];
  const api = {
    put(m, x, z, r = 0, y = 0, col = true) { R.items.push({ m, x: +x.toFixed(3), y, z: +z.toFixed(3), r: +r.toFixed(4), col }); },
    spot(k, x, z, r, extra = {}) { R.spots.push({ k, x: +x.toFixed(3), z: +z.toFixed(3), r: +r.toFixed(4), ...extra }); },
    seat(m, x, z, r, sy, extra = {}) { api.put(m, x, z, r); const [sx, szz] = L(x, z, r, 0, 0.05), [ex, ez] = L(x, z, r, 0, 0.75); api.spot(extra.k || 'sit', sx, szz, r, { y: sy, sx: +ex.toFixed(3), sz: +ez.toFixed(3), ...extra }); },
    sofaSeats(m, len, x, z, r, extra = {}) { api.put(m, x, z, r); const n = Math.max(1, Math.round((len - 0.36) / 0.7)), cw = (len - 0.36) / n;
      for (let k = 0; k < n; k++) { const lx = -len / 2 + 0.18 + (k + 0.5) * cw, [sx, sz] = L(x, z, r, lx, 0.1), [ex, ez] = L(x, z, r, lx, 0.85); api.spot('sit', sx, sz, r, { y: 0.45, sx: +ex.toFixed(3), sz: +ez.toFixed(3), ...extra }); } },
    screen(id, x, y, z, r, w, h, kind) { R.screens.push({ id, kind, x: +x.toFixed(3), y, z: +z.toFixed(3), r: +r.toFixed(4), w, h }); },
    L, lights: R.lights,
  };
  fill(api, R); rooms[key] = R;
}
const HOME_P = [
  { floor: ['parquet', 0xb98a5e, 0xa87a50], wall: 0xe9e2d8, wallBack: 0xb5654a, sofa: 0x3a3d44, rug: [0xd9d2c4, 0x8a6a5a], kit: 0xf2f2ee, cover: 0x2f6fd6, tiles: ['tiles', 0xe8e4dc, 0x9a9690] },
  { floor: ['parquet', 0x6a4a35, 0x5e4230], wall: 0xf2f2f2, wallBack: 0x8fb8d8, sofa: 0xd8cfc0, rug: [0x7fb2c8, 0x2f5f9e], kit: 0x3f7360, cover: 0xe8a0a0, tiles: ['tiles', 0xf4f4f0, 0x3a3d44] },
  { floor: ['parquet', 0xd8c8a8, 0xccb998], wall: 0xdfe8d8, wallBack: 0xe8c890, sofa: 0x4f7f6a, rug: [0xe8b8a0, 0xa0503a], kit: 0xe8c070, cover: 0x3f9a4a, tiles: ['tiles', 0xd8e8f0, 0x6a9ab8] },
];
for (let v = 0; v < 3; v++) {
  const P = HOME_P[v], W = 12, D = 9, doorX = -2.2;
  const sh = shell(`room_home_${v}`, W, D, { floor: P.floor, wall: P.wall, wallBack: P.wallBack, doorX, winBack: [-3.6, 3.0], winLeft: [-1.0, 2.6],
    zones: [[0.6, -4.5, 6, 0.4, P.tiles], [0.6, 1.4, 6, 4.5, ['carpet', 0xc8c0d0, 0xbcb4c4]]], parts: [[0.6, 1.0, 3.4, 1.25, 1.4], [4.6, 1.0, 6, 1.25, 1.4], [0.55, 1.0, 0.8, 4.5, 1.4]] });
  room(`home_${v}`, W, D, doorX, sh, (a) => {
    // soggiorno: TV di fronte al divano, stereo, libreria, poltrona
    a.put(tvUnit(2.0), -3.2, -4.2, 0); a.screen('tv', -3.2, 1.0, -4.235, 0, 1.22, 0.68, 'tv'); a.spot('tv', -3.2, -3.35, Math.PI, { screen: 'tv', label: 'la TV' });
    a.put(rug(4.2, 2.8, ...P.rug), -3.2, -1.9, 0, 0, false);
    a.put(coffeeTable(), -3.2, -2.1, 0);
    a.sofaSeats(sofa(2.6, P.sofa), 2.6, -3.2, -0.55, Math.PI, { screen: 'tv' });
    a.seat(armchair(P.sofa), -5.25, -2.3, Math.PI / 2, 0.45, { screen: 'tv' });
    a.put(stereo(), -0.9, -4.25, 0); a.spot('stereo', -0.9, -3.5, Math.PI, { label: 'lo stereo' });
    a.put(bookshelf(), -5.78, 0.6, Math.PI / 2); a.spot('use', -5.1, 0.6, -Math.PI / 2, { label: 'Leggi un libro', msg: 'Ti metti a leggere un giallo…' });
    a.put(plant(1), -5.5, -4.0, 0); a.put(floorLamp(), -5.4, -0.6, 0); a.lights.push({ x: -5.4, y: 1.6, z: -0.6 });
    a.put(picture(0x3f8a5a), -1.0, -4.5, 0, 1.4, false);
    // cucina e pranzo
    a.put(kitchen(3.8, P.kit), 2.9, -4.18, 0); a.spot('use', 2.0, -3.4, Math.PI, { label: 'Prepara un caffè', msg: 'Che profumo di caffè!', heal: 5 });
    a.put(fridge(), 5.45, -4.1, 0); a.spot('use', 5.45, -3.3, Math.PI, { label: 'Prendi una bibita', msg: 'Pssst! Una bibita fresca.', heal: 5 });
    a.put(tableRect(1.6, 0.9), 3.1, -1.5, 0);
    for (const [dx, dz, r] of [[-0.4, -0.75, 0], [0.4, -0.75, 0], [-0.4, 0.75, Math.PI], [0.4, 0.75, Math.PI]]) a.seat(chair(0xc49a6c, WOOD_D), 3.1 + dx, -1.5 + dz, r, 0.5);
    a.put(plant(0.7), 5.6, -0.2, 0);
    // camera da letto (davanti, dietro il tramezzo basso)
    a.put(bed(P.cover), 4.75, 3.0, -Math.PI / 2); a.spot('lie', 4.8, 3.0, -Math.PI / 2, { y: 0.55, sx: 3.3, sz: 3.0, label: 'Sdraiati' });
    a.put(nightstand(), 5.6, 1.75, -Math.PI / 2); a.lights.push({ x: 5.6, y: 0.9, z: 1.75 });
    a.put(wardrobe(), 1.25, 3.4, Math.PI / 2); a.spot('use', 2.0, 3.4, -Math.PI / 2, { label: "Apri l'armadio", msg: 'Camicie, maglioni… niente di nuovo.' });
    a.put(rug(1.6, 1.2, 0xe8e0f0, 0x8a7aa0), 3.1, 3.0, 0, 0, false);
    a.lights.push({ x: -3, y: 2.4, z: -1.5 }, { x: 3, y: 2.4, z: -2 });
  });
}
const OFF_P = [
  { floor: ['carpet', 0x6a7888, 0x627080], wall: 0xeef0f2, wallBack: 0x2f5f9e, chair: 0x2b2b30, desk: WHITE },
  { floor: ['carpet', 0x8a8478, 0x807a6e], wall: 0xf4efe6, wallBack: 0x3f7360, chair: 0xc8463a, desk: 0xe8dcc4 },
  { floor: ['carpet', 0x5a5d66, 0x52555e], wall: 0xf2f2f2, wallBack: 0x7a3f7a, chair: 0x2f6fd6, desk: 0xd8d8d8 },
];
for (let v = 0; v < 3; v++) {
  const P = OFF_P[v], W = 14, D = 10, doorX = 0.6;
  const sh = shell(`room_office_${v}`, W, D, { floor: P.floor, wall: P.wall, wallBack: P.wallBack, doorX, winBack: [-4.8, -1.6], winLeft: [-2.5, 1.5], zones: [[2.4, 1.6, 7, 5, ['tiles', 0xe8e4dc, 0xd8d4cc]]], parts: [[1.6, -5, 1.85, -0.5, 1.3, 0xb8d8e8]] });
  room(`office_${v}`, W, D, doorX, sh, (a) => {
    let n = 0;
    for (const z of [-3.3, -0.2]) for (const x of [-5.2, -3.2, -1.2]) {             // scrivanie con computer: ci si siede e lo si accende
      const id = 'pc' + n++; a.put(desk(P.desk), x, z, 0); a.screen(id, x, 1.03, z - 0.195, 0, 0.54, 0.32, 'pc');
      a.seat(officeChair(P.chair), x, z + 0.72, Math.PI, 0.52, { k: 'desk', screen: id });
    }
    a.put(plant(1), -6.4, -4.4, 0); a.put(plant(0.8), -6.4, 2.6, 0);
    // sala riunioni dietro la vetrata bassa
    a.put(tableRect(3.0, 1.2, 0xf4f4f2, METAL), 4.4, -2.6, 0);
    for (const dx of [-1, 0, 1]) { a.seat(officeChair(P.chair), 4.4 + dx, -3.55, 0, 0.52); a.seat(officeChair(P.chair), 4.4 + dx, -1.65, Math.PI, 0.52); }
    a.put(whiteboard(), 4.4, -4.96, 0, 0.9, false); a.spot('use', 4.4, -4.3, Math.PI, { label: 'Scrivi sulla lavagna', msg: 'Disegni un grafico che sale. Ottimo!' });
    a.put(copier(), 2.4, -4.45, 0); a.spot('copier', 2.4, -3.6, Math.PI, { label: 'Fai una fotocopia' });
    a.put(waterCooler(), 6.5, 0.4, -Math.PI / 2); a.spot('use', 5.8, 0.4, Math.PI / 2, { label: "Bevi un bicchiere d'acqua", msg: 'Glu glu… che fresca!', heal: 5 });
    a.put(coffeeBar(), -6.5, -1.7, Math.PI / 2); a.spot('use', -5.8, -1.7, -Math.PI / 2, { label: 'Prendi un caffè', msg: 'Caffè della macchinetta: si fa quel che si può.', heal: 5 });
    // ingresso: reception e divanetto d'attesa
    a.put(reception(2.4), 4.2, 3.0, 0); a.put(plant(0.9), 6.4, 4.4, 0);
    a.sofaSeats(sofa(2.0, 0x3a3d44), 2.0, -3.6, 3.6, Math.PI / 2 * 0 + Math.PI);
    a.put(coffeeTable(0xf4f4f2), -3.6, 2.6, 0);
    a.lights.push({ x: -3, y: 2.4, z: -2 }, { x: 4, y: 2.4, z: -2 }, { x: 0, y: 2.4, z: 3 });
  });
}
const BAR_P = [
  { floor: ['check', 0x2a2b33, 0xe8e4dc], wall: 0x6a4a3e, wallBack: 0x3b2a22, chair: 0xc8463a, top: WOOD_L },
  { floor: ['parquet', 0x8a5a3a, 0x7a4e32], wall: 0x2f5f6a, wallBack: 0x1f3f4a, chair: 0xe8c070, top: 0xf2f2ee },
  { floor: ['tiles', 0xd8c8a8, 0xb8a888], wall: 0xc8e0d0, wallBack: 0x3f7360, chair: 0x2f6fd6, top: 0xe8a0a0 },
];
for (let v = 0; v < 3; v++) {
  const P = BAR_P[v], W = 12, D = 9, doorX = 2.6;
  const sh = shell(`room_bar_${v}`, W, D, { floor: P.floor, wall: P.wall, wallBack: P.wallBack, doorX, winBack: [3.2], winLeft: [-0.5, 2.6] });
  room(`bar_${v}`, W, D, doorX, sh, (a, R) => {
    a.put(bottleShelf(5.6), -2.2, -4.28, 0);
    a.put(barCounter(5.4), -2.2, -2.6, 0);
    a.spot('order', -2.2, -1.65, Math.PI, { label: 'Ordina da bere (€ 3)', msg: 'Il barista ti serve una bibita fresca.', cost: 3, heal: 10 });
    for (let k = 0; k < 5; k++) a.seat(stool(P.chair), -4.4 + k * 1.1, -1.85, Math.PI, 0.78);
    R.people.push({ look: 'walker2', x: -2.8, z: -3.5, r: 0 });                            // barista
    a.put(tvWall(), 3.4, -4.48, 0, 1.6); a.screen('tv', 3.4, 1.98, -4.475, 0, 1.22, 0.68, 'tv'); a.spot('tv', 3.4, -3.6, Math.PI, { screen: 'tv', label: 'la TV' });
    a.put(jukebox(), 5.4, -4.1, 0); a.spot('stereo', 5.4, -3.3, Math.PI, { label: 'il jukebox' });
    for (const [x, z] of [[1.6, -1.2], [4.2, -1.0], [1.4, 1.6], [4.4, 1.9], [-3.6, 2.2], [-1.0, 2.6]]) {
      a.put(tableRound(0.8, P.top), x, z, 0);
      for (const r of [Math.PI / 2, -Math.PI / 2]) { const [cx, cz] = a.L(x, z, r, 0, -0.72); a.seat(chair(P.chair), cx, cz, r, 0.5); }
    }
    a.put(plant(1), -5.4, 3.8, 0); a.put(plant(0.8), 5.5, 3.6, 0);
    a.put(picture(0xe8c070), 0.6, -4.5, 0, 1.4, false); a.put(picture(0x2f5f9e), -5.5, 0.8, Math.PI / 2, 1.4, false);
    a.lights.push({ x: -2, y: 2.4, z: -2.5 }, { x: 3, y: 2.4, z: 0 }, { x: -2, y: 2.4, z: 2.5 });
  });
}
fs.writeFileSync(path.join(OUT, 'interiors.json'), JSON.stringify({ rooms, boxes: BOXES }));
console.log('interni:', Object.keys(rooms).length, 'stanze,', Object.keys(MODELS).length, 'mobili');
