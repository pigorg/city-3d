// Mondo della demo "retro" in stile costa (Florida / California): tre isole collegate da ponti stradali e ferroviari.
//   A (centro): paese di case basse e negozi        B (est): isola lunga con spiaggia
//   C (ovest): città con palazzi di 2-3 piani, sopraelevata, rotonda, semafori, e fuori città una pista da rally (salti, dune)
//   godot/assets/island/chunk_X_Z.glb, ground_X_Z.glb   geometria statica
//   godot/assets/island/city.json                        strade (grafo con curve e quote), ferrovia ad anello, collisioni, oggetti, punti chiave
// Cubetti da 12,5 cm (case) e 25 cm (terreno).
// Uso: node --max-old-space-size=8000 tools/vox/island.mjs      (MAP=x0,x1,z0,z1 stampa una mappa di controllo)
//      MAPFILE=tools/maps/nome.json  costruisce una mappa disegnata con l'editor (tools/editor) in godot/assets/maps/nome/
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Vox, meshVox, writeGLB, downsample, tint, hash, rnd, setSeed } from './engine.mjs';
import * as MD from './models.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../godot/assets');
const MAPFILE = process.env.MAPFILE ? path.resolve(process.env.MAPFILE) : null;
const LAY = MAPFILE ? JSON.parse(fs.readFileSync(MAPFILE, 'utf8')) : null;          // mappa dell'editor: isole, strade, ferrovia, pista, edifici, alberi...
if (LAY && !(LAY.islands || []).length) { console.log('la mappa non ha isole'); process.exit(1); }
const OUT = LAY ? path.join(ROOT, 'maps', LAY.name) : path.join(ROOT, 'island');
fs.mkdirSync(OUT, { recursive: true });
setSeed(11);
const t0 = Date.now();
const G = 0.5;                       // quota di prati e strade
const HB = 0.125;                    // cubetto delle case
const RW = 4.0;                      // mezza larghezza della strada
const SW = 1.6;                      // marciapiede
const WATER_Y = -0.55;
const [X0, X1, Z0, Z1] = LAY ? (() => { const a = LAY.islands.flatMap(i => i.pts); return [Math.floor(Math.min(...a.map(p => p[0])) - 40), Math.ceil(Math.max(...a.map(p => p[0])) + 40), Math.floor(Math.min(...a.map(p => p[1])) - 40), Math.ceil(Math.max(...a.map(p => p[1])) + 40)]; })()
  : [-392, 470, -152, 108];   // area del mondo

/* ============================== RACCOLTA ============================== */
const instances = [], colliders = [], markers = {}, doors = [], props = [], parking = [], labels = [], poles = [], pads = [], crossings = [], bumps = [];
function put(vox, S, x, y, z, r = 0, opts = {}) {
  if (HAS_T && !opts.abs) y += TY(x, z);                                          // rilievi: appoggia l'oggetto al terreno
  const m = meshVox(vox, S, { noise: false, ...opts });
  const ox = -(m.min[0] + m.max[0]) / 2, oz = -(m.min[2] + m.max[2]) / 2, oy = opts.keepY ? 0 : -m.min[1];
  instances.push({ m, ox, oy, oz, x, y, z, r, ns: !!opts.noShadow });
  if (opts.col !== 'none') { const b = opts.col || [m.min[0] + ox, 0, m.min[2] + oz, m.max[0] + ox, m.max[1] + oy, m.max[2] + oz]; addBox(b, x, y, z, r, opts.h); }
  return { m, ox, oy, oz };
}
function addBox([x0, y0, z0, x1, y1, z1], x, y, z, r, h) {
  const c = Math.cos(r), s = Math.sin(r), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const b = { x: +(x + cx * c + cz * s).toFixed(3), y: +(y + (y0 + y1) / 2).toFixed(3), z: +(z - cx * s + cz * c).toFixed(3), sx: +(x1 - x0).toFixed(3), sy: +(y1 - y0).toFixed(3), sz: +(z1 - z0).toFixed(3), r: +r.toFixed(4) };
  if (h !== undefined) b.h = h;                                                    // edificio: colore del muro (si rovina negli urti)
  colliders.push(b);
}
const mark = (name, x, z, rot = 0) => { markers[name] = { x: +x.toFixed(2), y: HAS_T ? +(G + TY(x, z)).toFixed(3) : G, z: +z.toFixed(2), rot: +rot.toFixed(4) }; };
const label = (text, x, y, z, rot, size = 1, col = '#ffffff') => labels.push({ text, x: +x.toFixed(2), y: +(HAS_T ? y + TY(x, z) : y).toFixed(2), z: +z.toFixed(2), rot: +rot.toFixed(4), size, col });
const pick = a => a[Math.floor(rnd() * a.length)];
const sstep = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

/* ============================== GEOMETRIA DELLE ISOLE ============================== */
const pointIn = (poly, x, z) => { let ins = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; } return ins; };
const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return [Math.hypot(px - ax - dx * t, pz - az - dz * t), t]; };
const polyDist = (poly, x, z) => { let d = 1e9; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1])[0]); } return d; };
function smooth(poly, n = 3) {
  for (let k = 0; k < n; k++) { const o = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } poly = o; }
  return poly;
}
const IA_RAW = [[-66, -50], [-30, -60], [20, -58], [64, -52], [70, -10], [70, 14], [66, 52], [30, 66], [-20, 68], [-62, 58], [-72, 10]], ISLAND_A = smooth(IA_RAW);
const B_ANG = -0.3, B_TIP = [190, 2], BK = 0.74;
const bOutlineLocal = [[-175, -2], [-150, -24], [-100, -36], [-40, -44], [20, -50], [80, -58], [125, -70], [160, -60], [178, -30], [172, 8], [150, 38], [110, 52], [60, 50], [0, 46], [-60, 40], [-120, 28], [-160, 14]];
const bToWorld = ([u, v]) => { const c = Math.cos(B_ANG), s = Math.sin(B_ANG), U = (u + 175) * BK, V = v * BK; return [U * c - V * s + B_TIP[0], U * s + V * c + B_TIP[1]]; };
function bLocal(x, z) { const c = Math.cos(B_ANG), s = Math.sin(B_ANG), dx = x - B_TIP[0], dz = z - B_TIP[1]; return [(dx * c + dz * s) / BK - 175, (-dx * s + dz * c) / BK]; }
const ISLAND_B = smooth(bOutlineLocal.map(bToWorld));
const IC_RAW = [[-137, -40], [-150, -82], [-200, -98], [-270, -102], [-335, -92], [-376, -52], [-382, 20], [-366, 74], [-312, 100], [-240, 104], [-178, 102], [-148, 78], [-135, 30]], ISLAND_C = smooth(IC_RAW);
const ISLANDS = LAY ? LAY.islands.map(i => smooth(i.pts, i.smooth ?? 2)) : [ISLAND_A, ISLAND_B, ISLAND_C];
const BEACHES = LAY ? (LAY.beaches || []).map(b => b.pts) : [];
const BBOX = ISLANDS.map(p => [Math.min(...p.map(q => q[0])) - 4, Math.min(...p.map(q => q[1])) - 4, Math.max(...p.map(q => q[0])) + 4, Math.max(...p.map(q => q[1])) + 4]);
const onLand = (x, z) => ISLANDS.some((p, i) => x > BBOX[i][0] && x < BBOX[i][2] && z > BBOX[i][1] && z < BBOX[i][3] && pointIn(p, x, z));
const shoreDist = (x, z) => Math.min(...ISLANDS.map(p => polyDist(p, x, z)));
const isBeachSide = (x, z) => LAY ? BEACHES.some(b => pointIn(b, x, z)) : (pointIn(ISLAND_A, x, z) && z > 50) || (pointIn(ISLAND_B, x, z) && bLocal(x, z)[1] > 37);
const onC = (x, z) => !LAY && x < -128;

/* ============================== STRADE (curve, quote, rotonda, sopraelevata) ============================== */
function spline(ctrl, step = 3) {                                                  // Catmull-Rom: passa per i punti di controllo
  const pts = [ctrl[0].slice()], ci = [0];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      pts.push(k === n ? p2.slice() : [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
    ci.push(pts.length - 1);
  }
  return { pts, ci };
}
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const straight = (a, b) => [a, lerp2(a, b, 1 / 3), lerp2(a, b, 2 / 3), b];          // punti allineati: il tratto resta dritto (ponti)
const bridgeB = bToWorld([-168, 0]);
const BL = a => a.map(bToWorld);
const RO = [-200, -6], RR = 11, r45 = RR * Math.SQRT1_2;                           // rotonda della città C
const ring = (dx, dz) => [RO[0] + dx, RO[1] + dz];
const ROAD_DEF0 = [
  // isola A
  ['A1', [[-62, -6], [-35, -14], [0, -10], [34, -2], [58, 0]], { shops: true }],
  ['A2', [[-35, -14], [-30, -38], [5, -46], [40, -38], [54, -18], [58, 0]], {}],
  ['A3', [[0, -10], [4, 12], [-8, 30], [-38, 36], [-58, 26], [-62, -6]], {}],
  ['A4', [[58, 0], [56, 22], [40, 34], [14, 36], [-8, 30]], {}],
  ['BR', [[58, 0], ...straight([70, 0], bridgeB)], { bridge: true }],
  // isola B
  ['BM', BL([[-168, 0], [-150, -2], [-110, -8], [-60, -12], [0, -8], [60, -14], [120, -18], [150, -8]]), { shops: true }],
  ['BN', BL([[-60, -12], [-30, -32], [30, -38], [90, -44], [135, -44], [150, -8]]), {}],
  ['BS', BL([[-60, -12], [-46, 10], [-20, 24], [40, 28], [100, 30], [140, 18], [150, -8]]), {}],
  ['BL1', BL([[0, -8], [-12, 10], [-20, 24]]), {}],
  ['BL2', BL([[60, -14], [78, -32], [90, -44]]), {}],
  ['BL3', BL([[60, -14], [84, 8], [100, 30]]), {}],
  // ponte verso C e città C (griglia, rotonda al centro, semafori agli incroci)
  ['BRC', [[-62, -6], ...straight([-72, -6], [-138, -6]), [-160, -6]], { bridge: true, city: true }],
  ['C1', [[-160, -50], [-160, -28], [-160, -6], [-160, 40]], { city: true }],
  ['C2', [[-240, -50], [-240, -28], [-240, -6], [-240, 40]], { city: true }],
  ['C3', [[-160, -50], [-200, -50], [-240, -50]], { city: true }],
  ['C4', [[-160, 40], [-200, 40], [-240, 40]], { city: true }],
  ['C5', [[-160, -6], ring(RR, 0)], { city: true }],
  ['C6', [ring(-RR, 0), [-240, -6]], { city: true }],
  ['C7', [[-200, -50], ring(0, -RR)], { city: true }],
  ['C8', [ring(0, RR), [-200, 40]], { city: true }],
  ['CRa', [ring(RR, 0), ring(r45, r45), ring(0, RR)], { ring: true }],
  ['CRb', [ring(0, RR), ring(-r45, r45), ring(-RR, 0)], { ring: true }],
  ['CRc', [ring(-RR, 0), ring(-r45, -r45), ring(0, -RR)], { ring: true }],
  ['CRd', [ring(0, -RR), ring(r45, -r45), ring(RR, 0)], { ring: true }],
  ['EL', [[-240, -28], [-200, -28], [-160, -28]], { city: true, elev: 6.0, ramp: 26 }],   // sopraelevata sopra la via della rotonda
  ['C9', [[-240, -6], [-268, -6]], {}],                                                    // verso la pista da rally
];
const ROAD_DEF = LAY ? (LAY.roads || []).filter(r => r.pts.length > 1).map((r, i) => [r.name || 'R' + i, r.pts, { shops: r.type === 'negozi', city: r.type === 'citta', ...(r.ring ? { ring: true } : {}), ...(r.elev ? { elev: r.elev, ramp: r.ramp ?? 26 } : {}) }]) : ROAD_DEF0;
const ROADS = ROAD_DEF.map(([name, ctrl, o]) => { const { pts, ci } = spline(ctrl, o.ring ? 2 : 3), cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { name, ctrl, pts, ci, cum, len: cum[cum.length - 1], ...o }; });
const roadBy = n => ROADS.find(r => r.name === n);
const ELEV_PAD = 7;                                                                // la rampa comincia dopo l'incrocio, non in mezzo
const elevAt = (road, s) => road.elev ? road.elev * Math.min(sstep((s - ELEV_PAD) / road.ramp), sstep((road.len - s - ELEV_PAD) / road.ramp)) : 0;
function at(road, s) {
  s = Math.max(0, Math.min(road.len - 0.001, s)); let i = 1; while (i < road.cum.length - 1 && road.cum[i] < s) i++;
  const a = road.pts[i - 1], b = road.pts[i], l = road.cum[i] - road.cum[i - 1], t = l ? (s - road.cum[i - 1]) / l : 0, dx = (b[0] - a[0]) / (l || 1), dz = (b[1] - a[1]) / (l || 1);
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx, dz };
}
const nodes = [], edges = [];
const node = (x, z) => { for (let i = 0; i < nodes.length; i++) if (Math.hypot(nodes[i][0] - x, nodes[i][1] - z) < 0.5) return i; nodes.push([+x.toFixed(2), +z.toFixed(2)]); return nodes.length - 1; };
for (const [ri, r] of ROADS.entries()) {
  let prevK = 0, prevN = node(...r.ctrl[0]);
  for (let k = 1; k < r.ctrl.length; k++) {
    const p = r.ctrl[k], shared = k === r.ctrl.length - 1 || ROADS.some((o, oi) => oi !== ri && o.ctrl.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5));
    if (!shared) continue;
    const n = node(...p);
    const e = [prevN, n, r.pts.slice(r.ci[prevK], r.ci[k] + 1).map(([x, z], i) => { const q = [+x.toFixed(2), +z.toFixed(2)]; if (r.elev) q.push(+(G + elevAt(r, r.cum[r.ci[prevK] + i])).toFixed(3)); return q; })];
    e.road = r; e.i0 = r.ci[prevK]; edges.push(e);
    prevK = k; prevN = n;
  }
}
const deg = nodes.map((_, i) => edges.filter(e => e[0] === i || e[1] === i).length);
const ringNode = nodes.map(n => Math.abs(Math.hypot(n[0] - RO[0], n[1] - RO[1]) - RR) < 0.6);
const isJunction = (x, z, r) => nodes.some((n, i) => deg[i] > 2 && Math.hypot(n[0] - x, n[1] - z) < r);
const signals = nodes.map((n, i) => i).filter(i => deg[i] >= 3 && (LAY ? ROADS.some(r => r.city && r.ctrl.some(q => Math.hypot(q[0] - nodes[i][0], q[1] - nodes[i][1]) < 0.5)) && !ROADS.some(r => r.ring && r.ctrl.some(q => Math.hypot(q[0] - nodes[i][0], q[1] - nodes[i][1]) < 0.5)) : onC(nodes[i][0], nodes[i][1]) && !ringNode[i] && nodes[i][0] < -150));
const SEGS = [], GRID = new Map(), GC = 10, GPAD = 30, gk = (a, b) => a * 100000 + b;
for (const r of ROADS) for (let i = 1; i < r.pts.length; i++) SEGS.push({ s: [...r.pts[i - 1], ...r.pts[i]], cum: r.cum[i - 1], len: r.cum[i] - r.cum[i - 1], road: r });
SEGS.forEach((sg, i) => { const [x0, z0, x1, z1] = sg.s; for (let a = Math.floor((Math.min(x0, x1) - GPAD) / GC); a <= Math.floor((Math.max(x0, x1) + GPAD) / GC); a++) for (let b = Math.floor((Math.min(z0, z1) - GPAD) / GC); b <= Math.floor((Math.max(z0, z1) + GPAD) / GC); b++) { const k = gk(a, b); if (!GRID.has(k)) GRID.set(k, []); GRID.get(k).push(i); } });
function roadInfo(x, z, ground = false) {                                          // ground: solo strade a terra (non la sopraelevata)
  const l = GRID.get(gk(Math.floor(x / GC), Math.floor(z / GC))); let d = 1e9, along = 0, sg = null;
  if (l) for (const i of l) { const q = SEGS[i]; if (ground && q.road.elev && elevAt(q.road, q.cum) > 0.3) continue; const [dd, t] = segDist(x, z, ...q.s); if (dd < d) { d = dd; along = q.cum + t * q.len; sg = q; } }
  return { d, along, sg };
}

/* ============================== PISTA DA RALLY (isola C, fuori città) ============================== */
function closedSpline(ctrl, step = 3) { const n = ctrl.length, ext = [ctrl[n - 1], ...ctrl, ctrl[0], ctrl[1]], { pts, ci } = spline(ext, step); return pts.slice(ci[1], ci[n + 1] + 1); }
const TRACK_CTRL = [[-276, -6], [-282, -48], [-318, -80], [-356, -58], [-352, -14], [-360, 34], [-336, 72], [-298, 70], [-306, 34], [-284, 22]];
const TRACK = LAY ? ((LAY.track || []).length > 2 ? closedSpline(LAY.track, 3) : []) : closedSpline(TRACK_CTRL, 3);
const TRACK_CUM = [0]; for (let i = 1; i < TRACK.length; i++) TRACK_CUM.push(TRACK_CUM[i - 1] + Math.hypot(TRACK[i][0] - TRACK[i - 1][0], TRACK[i][1] - TRACK[i - 1][1]));
const TRACK_LEN = TRACK_CUM[TRACK_CUM.length - 1], TW = 5.5;
const TBOX = TRACK.length ? [Math.min(...TRACK.map(p => p[0])) - 40, Math.min(...TRACK.map(p => p[1])) - 40, Math.max(...TRACK.map(p => p[0])) + 40, Math.max(...TRACK.map(p => p[1])) + 40] : null;
function trackInfo(x, z) { if (!TBOX || (LAY ? x < TBOX[0] || x > TBOX[2] || z < TBOX[1] || z > TBOX[3] : x > -262)) return { d: 1e9, along: 0 }; let d = 1e9, along = 0; for (let i = 1; i < TRACK.length; i++) { const [dd, t] = segDist(x, z, ...TRACK[i - 1], ...TRACK[i]); if (dd < d) { d = dd; along = TRACK_CUM[i - 1] + t * (TRACK_CUM[i] - TRACK_CUM[i - 1]); } } return { d, along }; }
function trackAt(s) { s = ((s % TRACK_LEN) + TRACK_LEN) % TRACK_LEN; let i = 1; while (i < TRACK_CUM.length - 1 && TRACK_CUM[i] < s) i++; const a = TRACK[i - 1], b = TRACK[i], l = TRACK_CUM[i] - TRACK_CUM[i - 1], t = (s - TRACK_CUM[i - 1]) / l; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }; }

/* ============================== FERROVIA AD ANELLO (doppio binario sui ponti, giro di ritorno sulle isole B e C) ============================== */
const RAIL_OFF = 2.2, LOOP_R = 12;
const P_CTRL = [[-166, 58], [-150, 40], ...straight([-136, 24], [-68, 20]), [-40, 22], [6, 24], [34, 18], [52, 14], ...straight([74, 14], bToWorld([-166, 15])), bToWorld([-152, 10])];
const P = LAY ? ((LAY.rail || []).length > 1 ? spline(LAY.rail, 3).pts : []) : spline(P_CTRL, 3).pts;
if (process.env.EXPORT_LAYOUT) {                                                  // le isole di sempre come mappa dell'editor (punti di controllo veri)
  const r1 = a => a.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
  const roads = ROAD_DEF0.map(([name, ctrl, o]) => ({ name, type: o.city ? 'citta' : o.shops ? 'negozi' : 'normale', pts: r1(ctrl), ...(o.ring ? { ring: true } : {}), ...(o.elev ? { elev: o.elev, ramp: o.ramp } : {}) }));
  fs.writeFileSync(process.env.EXPORT_LAYOUT, JSON.stringify({ islands: [IA_RAW, bOutlineLocal.map(bToWorld), IC_RAW].map(p => ({ pts: r1(p), smooth: 3 })), beaches: [], roads, rail: r1(P_CTRL), track: r1(TRACK_CTRL) }));
  console.log('layout esportato'); process.exit(0);
}
const offsetLine = (pts, off) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [p[0] - dz / l * off, p[1] + dx / l * off]; });
function balloon(E, d) {                                                           // giro a goccia: entra dal binario di sinistra, esce da quello di destra
  const n = [-d[1], d[0]], c = [E[0] + d[0] * LOOP_R * 1.5, E[1] + d[1] * LOOP_R * 1.5], q = (a, b) => [c[0] + d[0] * a + n[0] * b, c[1] + d[1] * a + n[1] * b];
  const T1 = [E[0] - n[0] * RAIL_OFF, E[1] - n[1] * RAIL_OFF], T2 = [E[0] + n[0] * RAIL_OFF, E[1] + n[1] * RAIL_OFF];
  const ctrl = [[T1[0] - d[0] * 3, T1[1] - d[1] * 3], T1, q(-LOOP_R * 0.9, -LOOP_R * 0.45), q(0, -LOOP_R), q(LOOP_R, 0), q(0, LOOP_R), q(-LOOP_R * 0.9, LOOP_R * 0.45), T2, [T2[0] - d[0] * 3, T2[1] - d[1] * 3]];
  const { pts, ci } = spline(ctrl, 3); return { pts: pts.slice(ci[1] + 1, ci[7]), far: q(LOOP_R, 0), c };
}
// linee ferroviarie: aperte (doppio binario con un'ansa a goccia a ogni estremità) o ad anello chiuso. Ogni linea ha il suo treno.
const closedOffset = (pts, off) => offsetLine([pts[pts.length - 1], ...pts, pts[0]], off).slice(1, -1);
function railLine(ctrl, closed) {
  if (closed) { const P2 = closedSpline(ctrl, 3).slice(0, -1); return { P: P2, closed, railPts: closedOffset(P2, -RAIL_OFF), deco: closedOffset(P2, RAIL_OFF), far: [P2[Math.floor(P2.length / 3)], P2[Math.floor(P2.length * 2 / 3)]] }; }
  const P2 = spline(ctrl, 3).pts, dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const t1 = offsetLine(P2, -RAIL_OFF), t2 = offsetLine(P2, RAIL_OFF).reverse();     // t1: andata, t2: ritorno
  const lb = balloon(P2[P2.length - 1], dir(P2[P2.length - 2], P2[P2.length - 1])), lc = balloon(P2[0], dir(P2[1], P2[0]));
  return { P: P2, closed, railPts: [...t1, ...lb.pts, ...t2, ...lc.pts], deco: null, far: [lb.far, lc.far] };
}
const LINE_DEF = LAY ? (LAY.rails || ((LAY.rail || []).length > 1 ? [{ pts: LAY.rail, closed: !!LAY.railClosed }] : [])).filter(r => r.pts.length > (r.closed ? 2 : 1)) : [{ pts: P_CTRL, closed: false }];
const LINES = LINE_DEF.map(d => railLine(d.pts, !!d.closed && d.pts.length > 2));
const HAS_RAIL = LINES.length > 0;
const railPts = HAS_RAIL ? LINES[0].railPts : [];
const railSegs = [], railSegLine = [];
LINES.forEach((L, li) => { for (const pts of [L.railPts, L.deco]) if (pts) pts.forEach((p, i) => { railSegs.push([...p, ...pts[(i + 1) % pts.length]]); railSegLine.push(li); }); });
const railWater = railSegs.map(s => !onLand((s[0] + s[2]) / 2, (s[1] + s[3]) / 2));
const RGRID = new Map();
railSegs.forEach((q, i) => { if (railWater[i]) return; for (let a = Math.floor((Math.min(q[0], q[2]) - 8) / GC); a <= Math.floor((Math.max(q[0], q[2]) + 8) / GC); a++) for (let b = Math.floor((Math.min(q[1], q[3]) - 8) / GC); b <= Math.floor((Math.max(q[1], q[3]) + 8) / GC); b++) { const k = gk(a, b); if (!RGRID.has(k)) RGRID.set(k, []); RGRID.get(k).push(i); } });
const railDist = (x, z) => { const l = RGRID.get(gk(Math.floor(x / GC), Math.floor(z / GC))); let d = 1e9; if (l) for (const i of l) d = Math.min(d, segDist(x, z, ...railSegs[i])[0]); return d; };   // oltre 8 m: "lontano"
// passaggi a livello (i due binari vicini diventano un solo passaggio)
for (const [i, [ax, az, bx, bz]] of railSegs.entries()) {
  if (railWater[i]) continue;
  for (const q of SEGS) {
    if ((q.road.bridge || LAY) && !onLand((q.s[0] + q.s[2]) / 2, (q.s[1] + q.s[3]) / 2)) continue;
    if (q.road.elev && elevAt(q.road, q.cum) > 0.3) continue;
    const [cx, cz, dx2, dz2] = q.s, r1x = bx - ax, r1z = bz - az, r2x = dx2 - cx, r2z = dz2 - cz, den = r1x * r2z - r1z * r2x; if (Math.abs(den) < 1e-6) continue;
    const t = ((cx - ax) * r2z - (cz - az) * r2x) / den, u = ((cx - ax) * r1z - (cz - az) * r1x) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) continue;
    const x = ax + r1x * t, z = az + r1z * t, li = railSegLine[i], old = crossings.find(c => Math.hypot(c.x - x, c.z - z) < 8 && (c.line ?? 0) === li);
    if (old) { old.x = +((old.x + x) / 2).toFixed(2); old.z = +((old.z + z) / 2).toFixed(2); old.double = true; continue; }
    crossings.push({ x: +x.toFixed(2), z: +z.toFixed(2), r: +Math.atan2(r2x, r2z).toFixed(4), rr: +Math.atan2(r1x, r1z).toFixed(4), double: false, ...(LAY ? { line: li } : {}) });
  }
}

/* ============================== RILIEVI: montagne e blocchi (solo mappe dell'editor) ============================== */
const TERR = LAY ? [...(LAY.hills || []).filter(h => h.pts.length > 2).map(h => ({ hill: true, poly: smooth(h.pts, 2), h: Math.max(1, +h.h || 12) })),
  ...(LAY.blocks || []).filter(b => b.pts.length > 2).map(b => ({ hill: false, poly: b.pts, h: Math.max(0.5, +b.h || 4) }))] : [];
const HAS_T = TERR.length > 0, TK = 0.16;                                          // TK: pendenza massima delle strade (16%)
const vnoise = (x, z, k) => { const xi = Math.floor(x), zi = Math.floor(z), u = sstep(x - xi), v = sstep(z - zi), a = hash(xi, k, zi), b = hash(xi + 1, k, zi), c = hash(xi, k, zi + 1), d = hash(xi + 1, k, zi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const BW_ = X1 - X0 + 1, BH_ = Z1 - Z0 + 1, BASE = HAS_T ? new Float32Array(BW_ * BH_) : null;   // quota del rilievo, un valore per metro
if (HAS_T) for (const f of TERR) {
  const xs = f.poly.map(p => p[0]), zs = f.poly.map(p => p[1]), D = []; let R = 0;
  for (let z = Math.max(Z0, Math.floor(Math.min(...zs))); z <= Math.min(Z1, Math.ceil(Math.max(...zs))); z++) for (let x = Math.max(X0, Math.floor(Math.min(...xs))); x <= Math.min(X1, Math.ceil(Math.max(...xs))); x++)
    if (pointIn(f.poly, x, z)) { const d = polyDist(f.poly, x, z); D.push([x, z, d]); R = Math.max(R, d); }
  for (const [x, z, d] of D) {
    let H = f.hill ? f.h * (0.75 * sstep(d / R) + 0.25 * d / R) * (0.88 + 0.24 * vnoise(x / 9, z / 9, 21)) * (0.94 + 0.12 * vnoise(x / 3.5, z / 3.5, 22))   // montagna: cima arrotondata, un po' irregolare
      : f.h * sstep(d / Math.max(0.6, Math.min(R * 0.5, f.h * 0.3)));             // blocco: pareti ripide e cima piatta
    if (!onLand(x, z)) H = 0; else H *= sstep((shoreDist(x, z) - 1.5) / 6);
    const k = (x - X0) + (z - Z0) * BW_; if (H > BASE[k]) BASE[k] = H;
  }
}
const baseH = (x, z) => { const fx = x - X0, fz = z - Z0, i = Math.floor(fx), j = Math.floor(fz); if (!BASE || i < 0 || j < 0 || i >= BW_ - 1 || j >= BH_ - 1) return 0; const u = fx - i, v = fz - j, k = i + j * BW_; return BASE[k] * (1 - u) * (1 - v) + BASE[k + 1] * u * (1 - v) + BASE[k + BW_] * (1 - u) * v + BASE[k + BW_ + 1] * u * v; };
// quota delle strade: segue il rilievo ma con pendenza dolce; incroci, ponti, passaggi a livello e pista restano in piano tra loro
const PROF = new Map(), NODE_Y = nodes.map(() => 0);
if (HAS_T) {
  nodes.forEach(([x, z], i) => { if (!onLand(x, z) || railDist(x, z) < 6 || trackInfo(x, z).d < TW + 6) return; let s = 0, n = 0; for (let a = -6; a <= 6; a += 3) for (let b = -6; b <= 6; b += 3) { s += baseH(x + a, z + b); n++; } NODE_Y[i] = s / n; });
  for (const r of ROADS) { if (r.elev) continue;
    const n = Math.ceil(r.len) + 1, y = new Float32Array(n), pin = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const p = at(r, i); y[i] = baseH(p.x, p.z); if (!onLand(p.x, p.z) || railDist(p.x, p.z) < 5 || trackInfo(p.x, p.z).d < TW + 2) { y[i] = 0; pin[i] = 1; } }
    for (const [k, q] of r.ctrl.entries()) { const ni = nodes.findIndex(nn => Math.hypot(nn[0] - q[0], nn[1] - q[1]) < 0.5); if (ni < 0) continue; const s0 = r.cum[r.ci[k]];
      for (let i = Math.max(0, Math.floor(s0 - RW - 4)); i <= Math.min(n - 1, Math.ceil(s0 + RW + 4)); i++) { y[i] = NODE_Y[ni]; pin[i] = 1; } }
    for (let pass = 0; pass < 3; pass++) {
      const c = Float32Array.from(y); for (let i = 0; i < n; i++) if (!pin[i]) { let s = 0, m = 0; for (let j = Math.max(0, i - 7); j <= Math.min(n - 1, i + 7); j++) { s += c[j]; m++; } y[i] = s / m; }
      for (let i = 1; i < n; i++) if (!pin[i]) y[i] = Math.min(y[i - 1] + TK, Math.max(y[i - 1] - TK, y[i]));
      for (let i = n - 2; i >= 0; i--) if (!pin[i]) y[i] = Math.min(y[i + 1] + TK, Math.max(y[i + 1] - TK, y[i]));
    }
    PROF.set(r, y);
  }
  for (const e of edges) if (!e.road.elev) e[2].forEach((q, i) => q.push(+(G + roadY(e.road, e.road.cum[e.i0 + i])).toFixed(3)));
}
function roadY(r, s) { const y = PROF.get(r); if (!y) return 0; s = Math.max(0, Math.min(y.length - 1, s)); const i = Math.min(y.length - 2, Math.floor(s)), t = s - i; return y[i] + (y[i + 1] - y[i]) * t; }
// quota finale del terreno: rilievo raccordato alle strade (scarpate), ai binari e alla pista
function terrRaw(x, z) {
  if (!onLand(x, z)) return 0;
  let b = baseH(x, z);
  const ri = roadInfo(x, z, true);
  if (ri.sg && !ri.sg.road.elev) { const ry = roadY(ri.sg.road, ri.along), d0 = RW + SW + 0.4; if (ri.d < d0) b = ry; else { const M = Math.min(24, Math.max(2.5, Math.abs(b - ry) * 1.2)); if (ri.d < d0 + M) b = ry + (b - ry) * sstep((ri.d - d0) / M); } }
  if (b > 0) { const rd = railDist(x, z); if (rd < 3) b = 0; else if (rd < 8) b *= sstep((rd - 3) / 5); }
  if (b > 0 && TRACK.length) { const ti = trackInfo(x, z); if (ti.d < TW + 1.5) b = 0; else if (ti.d < TW + 12) b *= sstep((ti.d - TW - 1.5) / 10.5); }
  return b;
}
const FW_ = (X1 - X0) * 2 + 1, FH_ = (Z1 - Z0) * 2 + 1, FG = HAS_T ? new Float32Array(FW_ * FH_) : null;   // ogni 50 cm
if (HAS_T) { for (let j = 0; j < FH_; j++) for (let i = 0; i < FW_; i++) FG[i + j * FW_] = terrRaw(X0 + i / 2, Z0 + j / 2); console.log('rilievi:', TERR.length, 'quota massima', FG.reduce((a, b) => Math.max(a, b), 0).toFixed(1), 'm'); }
function TY(x, z) { const fx = (x - X0) * 2, fz = (z - Z0) * 2, i = Math.floor(fx), j = Math.floor(fz); if (!FG || i < 0 || j < 0 || i >= FW_ - 1 || j >= FH_ - 1) return 0; const u = fx - i, v = fz - j, k = i + j * FW_; return FG[k] * (1 - u) * (1 - v) + FG[k + 1] * u * (1 - v) + FG[k + FW_] * (1 - u) * v + FG[k + FW_ + 1] * u * v; }

/* ============================== OCCUPAZIONE ============================== */
const OCC = new Set(), oc = (x, z) => Math.floor(x) + ',' + Math.floor(z);
const occupy = (x0, z0, x1, z1) => { for (let x = Math.floor(x0); x <= x1; x++) for (let z = Math.floor(z0); z <= z1; z++) OCC.add(x + ',' + z); };
const isFree = (x0, z0, x1, z1) => { for (let x = Math.floor(x0); x <= x1; x++) for (let z = Math.floor(z0); z <= z1; z++) if (OCC.has(x + ',' + z)) return false; return true; };
function footFree(cx, cz, hw, hd, r, margin = 1, nearRoad = RW + 1.5) {
  const c = Math.cos(r), s = Math.sin(r);
  for (let a = -hw - margin; a <= hw + margin + 0.01; a += 1) for (let b = -hd - margin; b <= hd + margin + 0.01; b += 1) {
    const x = cx + a * c + b * s, z = cz - a * s + b * c;
    if (!onLand(x, z) || shoreDist(x, z) < 3 || roadInfo(x, z).d < nearRoad || railDist(x, z) < 4 || OCC.has(oc(x, z)) || isBeachSide(x, z) || trackInfo(x, z).d < TW + 3) return false;
  }
  if (HAS_T) { let lo = 1e9, hi = -1e9; for (const [a, b] of [[0, 0], [-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]]) { const h = TY(cx + a * c + b * s, cz - a * s + b * c); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (hi - lo > 0.9) return false; }   // niente case sui pendii
  return true;
}
function occupyRot(cx, cz, hw, hd, r) { const c = Math.cos(r), s = Math.sin(r); for (let a = -hw; a <= hw; a += 0.5) for (let b = -hd; b <= hd; b += 0.5) OCC.add(oc(cx + a * c + b * s, cz - a * s + b * c)); }
for (let x = X0; x < X1; x++) for (let z = Z0; z < Z1; z++) {
  if (!onLand(x + 0.5, z + 0.5)) continue;
  const ri = roadInfo(x + 0.5, z + 0.5);
  if ((ri.d < RW + SW - 0.5 && !ri.sg?.road.bridge) || ri.d < RW + 0.5 || railDist(x + 0.5, z + 0.5) < 3 || trackInfo(x + 0.5, z + 0.5).d < TW + 1) OCC.add(x + ',' + z);
}
if (!LAY) occupy(RO[0] - RR + 4, RO[1] - RR + 4, RO[0] + RR - 4, RO[1] + RR - 4);

/* ============================== MODELLI ============================== */
const WALLS = [0xece4d4, 0xdcc9a6, 0xa9c8d2, 0xc6d7b0, 0xe0b9a6, 0xa4b6cc, 0xf0e2bf, 0xd4d0c8, 0xe8d0d8];
const DECO = [0xf2d6c8, 0xbfe0dc, 0xf4e3b2, 0xd8cdea, 0xf6c9b4, 0xc9e2c4, 0xeeeeea, 0xb8d4e8];  // palazzi della città C (pastello)
const ROOFS = [0x8b5a3c, 0xa0503a, 0x6d7480, 0x4f6d5c, 0x7a4b3a, 0x3f4a5c, 0x8a8f98];
const SIGNS = [0x2f5f9e, 0xb8402e, 0x2f7a5a, 0x7a3f7a, 0xc8872a, 0x2a2b33, 0x3a8aa8];
const GLASS = 0x2a3850, TRIM = 0xf4f1ea, FLOOR = 22;
/** edificio: casa o negozio di un piano, oppure palazzo di 2-3 piani (finestre per piano, balconi, fascia tra i piani) */
function house(o) {
  const v = new Vox(), W = Math.round(o.w * 8), D = Math.round(o.d * 8), floors = o.floors ?? 1, H = FLOOR * floors, wall = o.wall, roof = o.roof, base = o.stilts ? 8 : 2;
  const porch = o.porch ? 10 : 0;
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) for (let y = 0; y < base; y++) if (!o.stilts || y >= base - 1 || ((x < 2 || x > W - 3 || x % 12 < 2) && (z < 2 || z > D - 3))) v.set(x, y, z, o.stilts ? 0x8a6a4a : 0xb8b2a6);
  if (o.stilts) for (let y = 0; y < base; y++) for (let s = 0; s < 3; s++) v.set(Math.round(W / 2) + 4 + s, y, D + 2 + s, 0x9a7a52);
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) for (let y = base; y < base + H; y++) {
    if (x > 0 && x < W - 1 && z > 0 && z < D - 1) continue;
    const corner = (x < 1 || x > W - 2) && (z < 1 || z > D - 2), band = floors > 1 && (y - base) % FLOOR === 0 && y > base;
    v.set(x, y, z, corner || y === base ? tint(wall, 0.86) : band ? (o.band ?? TRIM) : (o.siding && y % 3 === 0 ? tint(wall, 0.93) : wall));
  }
  const win = (along, len, f) => { const yb = base + f * FLOOR; for (let p = 7; p + 9 < len - 4; p += 16) for (let a = -1; a < 10; a++) for (let y = yb + 7; y < yb + 18; y++) {
    const frame = a === -1 || a === 9 || y === yb + 7 || y === yb + 17; along(p + a, y, frame ? TRIM : (a < 4 && y > yb + 12 ? 0x4a6488 : GLASS)); } };
  for (let f = 0; f < floors; f++) {
    if (!o.shop || f > 0) win((p, y, c) => v.set(p, y, D - 1, c), W, f);
    win((p, y, c) => v.set(p, y, 0, c), W, f); win((p, y, c) => v.set(0, y, p, c), D, f); win((p, y, c) => v.set(W - 1, y, p, c), D, f);
    if (o.balcony && f > 0) for (let x = 4; x < W - 4; x++) for (let z = D; z < D + 6; z++) { const yb = base + f * FLOOR; v.set(x, yb, z, 0xd8d4cc); if (z === D + 5 || x === 4 || x === W - 5) for (let y = yb + 1; y < yb + 6; y++) if (y === yb + 5 || x % 3 === 0 || z !== D + 5) v.set(x, y, z, z === D + 5 && y < yb + 5 ? 0xe8e8e4 : TRIM); }
  }
  const dx = Math.round(W * (o.doorAt ?? 0.5)) - 4;
  if (o.shop) for (let x = 3; x < W - 3; x++) for (let y = base + 3; y < base + 16; y++) {
    if (x >= dx - 1 && x < dx + 9) continue;
    v.set(x, y, D - 1, (x - 3) % 14 === 0 || y === base + 3 || y === base + 15 ? TRIM : (y > base + 10 && (x % 14) < 5 ? 0x4a6488 : GLASS));
  }
  for (let x = dx - 1; x < dx + 9; x++) for (let y = base; y < base + 18; y++) v.set(x, y, D - 1, x === dx - 1 || x === dx + 8 || y === base + 17 ? TRIM : (o.shop && y > base + 4 && x > dx && x < dx + 7 ? GLASS : (o.door ?? 0x8a4a2e)));
  for (let x = dx - 2; x < dx + 10; x++) for (let z = D; z < D + 3; z++) v.set(x, base - 1, z, 0xd0cabe);
  if (porch) { for (let x = 2; x < W - 2; x++) for (let z = D; z < D + porch; z++) v.set(x, base - 1, z, 0xa88a62);
    for (const px of [2, W - 4, Math.round(W / 2) - 1]) for (let y = base; y < base + FLOOR; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) v.set(px + a, y, D + porch - 2 + b, TRIM);
    for (let x = 2; x < W - 2; x++) for (let y = base; y < base + 5; y++) if (x % 3 === 0 || y === base + 4) if (Math.abs(x - dx - 4) > 6) v.set(x, y, D + porch - 1, TRIM); }
  const top = base + H, ov = 3, DD = D + porch;
  let signY = top + 3;
  if (o.flat) {
    for (let x = -1; x < W + 1; x++) for (let z = -1; z < DD + 1; z++) { const e = x === -1 || x === W || z === -1 || z === DD; v.set(x, top, z, e ? tint(wall, 0.9) : roof); if (e) { v.set(x, top + 1, z, tint(wall, 0.9)); if (floors > 1) v.set(x, top + 2, z, tint(wall, 0.9)); } }
    if (o.ac) for (let x = 4; x < 12; x++) for (let z = 4; z < 10; z++) for (let y = top + 1; y < top + 5; y++) v.set(x, y, z, y === top + 4 ? 0x9aa0aa : 0xc8ccd4);
    if (o.vent) for (let x = W - 10; x < W - 7; x++) for (let z = 6; z < 9; z++) for (let y = top + 1; y < top + 4; y++) v.set(x, y, z, 0x8a8f98);
    if (o.tank) for (let x = W - 16; x < W - 6; x++) for (let z = DD - 14; z < DD - 4; z++) for (let y = top + 1; y < top + 12; y++) if (Math.hypot(x - (W - 11), z - (DD - 9)) < 5) v.set(x, y, z, y > top + 9 ? 0x6d7480 : 0x9aa0aa);
  } else {
    const alongX = W >= DD, span = alongX ? DD : W;
    for (let x = -ov; x < W + ov; x++) for (let z = -ov; z < DD + ov; z++) {
      const q = alongX ? z : x, d = Math.min(q + ov, span + ov - 1 - q), y = top + Math.floor(d / (o.low ? 3 : 2));
      const edge = alongX ? (x === -ov || x === W + ov - 1) : (z === -ov || z === DD + ov - 1);
      const rib = o.metal ? ((alongX ? x : z) % 3 === 0) : (Math.floor(d) % 6 === 5);
      v.set(x, y, z, edge ? tint(roof, 0.78) : (rib ? tint(roof, o.metal ? 0.84 : 0.88) : roof));
      v.set(x, y - 1, z, tint(roof, 0.7));
      if (!edge && (alongX ? (x === 0 || x === W - 1) : (z === 0 || z === DD - 1)) && (alongX ? z >= 0 && z < D : x >= 0 && x < W))
        for (let yy = top; yy < y - 1; yy++) v.set(x, yy, z, wall);
    }
    if (o.chimney) for (let x = W - 10; x < W - 6; x++) for (let z = 4; z < 8; z++) for (let y = top; y < top + Math.floor(span / 4) + 6; y++) v.set(x, y, z, y > top + Math.floor(span / 4) + 4 ? 0x5a5a5a : 0xb86a4a);
  }
  if (o.front) {
    const fh = o.front;
    for (let x = -1; x <= W; x++) for (let y = top; y < top + fh; y++) for (let z = D - 2; z < D; z++) v.set(x, y, z, y === top + fh - 1 ? tint(wall, 0.85) : wall);
    if (o.stepped) for (let x = Math.round(W * 0.3); x < Math.round(W * 0.7); x++) for (let y = top + fh; y < top + fh + 4; y++) for (let z = D - 2; z < D; z++) v.set(x, y, z, y === top + fh + 3 ? tint(wall, 0.85) : wall);
    if (o.sign) for (let x = 3; x < W - 3; x++) for (let y = top + 1; y < top + fh - 2; y++) v.set(x, y, D, (x === 3 || x === W - 4 || y === top + 1 || y === top + fh - 3) ? TRIM : o.sign);
    signY = top + fh / 2;
  } else if (o.sign) { for (let x = 4; x < W - 4; x++) for (let y = base + 18; y < base + FLOOR; y++) v.set(x, y, D, o.sign); signY = base + 20; }
  if (o.awning) for (let x = 1; x < W - 1; x++) for (let z = D; z < D + 7; z++) v.set(x, base + 19 - Math.floor((z - D) / 2), z, (x >> 2) % 2 ? o.awning : 0xffffff);
  return { v, W, D: DD, H: top + 12, signY: (signY + 0.5) * HB, height: (top + 2) * HB };
}
function waterTower() {
  const v = new Vox();
  for (let y = 0; y < 90; y++) for (const [x, z] of [[-14, -14], [12, -14], [-14, 12], [12, 12]]) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) v.set(x + a, y, z + b, 0x4f6b6a);
  for (const y of [30, 60]) for (let x = -14; x < 15; x++) { v.set(x, y, -13, 0x4f6b6a); v.set(x, y, 13, 0x4f6b6a); v.set(-13, y, x, 0x4f6b6a); v.set(13, y, x, 0x4f6b6a); }
  for (let y = 90; y < 122; y++) for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) { const d = Math.hypot(x, z); if (d > 20 || d < 18) continue; v.set(x, y, z, y > 116 || y < 93 ? 0x3f6f7a : 0xd8e4e6); }
  for (let y = 122; y < 132; y++) for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) { const d = Math.hypot(x, z); if (d <= 20 - (y - 122) * 2) v.set(x, y, z, 0x3f6f7a); }
  for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) if (Math.hypot(x, z) <= 20) v.set(x, 90, z, 0xd8e4e6);
  return v;
}
function umbrella(col) { const v = new Vox(); for (let y = 0; y < 14; y++) v.set(0, y, 0, 0xeeeeee); for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) { const d = Math.hypot(x, z); if (d <= 7) v.set(x, 14 - Math.floor(d / 3), z, (Math.floor(Math.atan2(z, x) * 4 / Math.PI) & 1) ? col : 0xffffff); } return v; }
function picnic(col) {
  const v = umbrella(col);
  for (let x = -6; x <= 6; x++) for (let z = -3; z <= 3; z++) v.set(x, 6, z, 0x9a7048);
  for (const z of [-6, 6]) for (let x = -6; x <= 6; x++) v.set(x, 3, z, 0x8a6040);
  for (const x of [-5, 5]) for (let y = 0; y < 6; y++) { v.set(x, y, -2, 0x6a4a30); v.set(x, y, 2, 0x6a4a30); }
  return v;
}
function pier(len) { const v = new Vox(); for (let x = 0; x < 16; x++) for (let z = 0; z < len * 4; z++) v.set(x, 0, z, (z % 3 === 0) ? 0x7a5c3c : 0x9a7a52); for (let z = 0; z < len * 4; z += 10) for (const x of [0, 15]) for (let y = -10; y < 3; y++) v.set(x, y, z, 0x5a4028); return v; }
function boat(col, seed) {
  const v = new Vox(), L = 36 + (seed % 3) * 6, Wd = 14;
  for (let z = 0; z < L; z++) { const tw = z > L - 12 ? Math.round((L - z) / 12 * (Wd / 2)) : Wd / 2;
    for (let x = -tw; x < tw; x++) for (let y = 0; y < 6; y++) { const sideX = x === -tw || x === tw - 1 || z === 0; if (y < 5 && !sideX && y > 0) continue; v.set(x, y, z, y === 5 && !sideX ? 0xc8b08a : y === 3 ? col : y < 2 ? 0x2a3040 : 0xf4f4f0); }
    for (let x = -tw + 1; x < tw - 1; x++) v.set(x, 2, z, 0xb89870); }
  for (let z = 10; z < 20; z++) for (let x = -5; x < 5; x++) for (let y = 6; y < 11; y++) if (z === 19 || y === 10 || x === -5 || x === 4) v.set(x, y, z, y === 10 ? 0xf4f4f0 : (y > 7 && z === 19 ? 0x3a5068 : 0xf4f4f0));
  return v;
}
function lifeguard() {
  const v = new Vox();
  for (const [x, z] of [[0, 0], [14, 0], [0, 14], [14, 14]]) for (let y = 0; y < 22; y++) v.set(x, y, z, 0xd8d4cc);
  for (let x = -2; x < 17; x++) for (let z = -2; z < 17; z++) v.set(x, 22, z, 0xb89a72);
  for (let x = 0; x < 15; x++) for (let z = 0; z < 15; z++) for (let y = 23; y < 33; y++) if (x === 0 || x === 14 || z === 0 || z === 14) v.set(x, y, z, y > 27 && y < 31 && x > 2 && x < 12 ? 0x2a3850 : 0xe8302a);
  for (let x = -2; x < 17; x++) for (let z = -2; z < 17; z++) v.set(x, 33, z, 0xf4f4f0);
  for (let z = 15; z < 30; z++) for (let x = 5; x < 10; x++) v.set(x, 22 - Math.floor((z - 15) * 1.4), z, 0xb89a72);
  return v;
}
function fence(len) {
  const v = new Vox(), L = Math.round(len * 8);
  for (let x = 0; x < L; x++) { for (let y = 1; y < 10; y++) if ((x + y) % 3 === 0) v.set(x, y, 0, 0xa4a8ae); v.set(x, 10, 0, 0x8a8f98); }
  for (let x = 0; x < L; x += 16) for (let y = 0; y < 11; y++) v.set(x, y, 0, 0x6d7480);
  for (let y = 0; y < 11; y++) v.set(L - 1, y, 0, 0x6d7480);
  return v;
}
function pylon(col) {
  const v = new Vox();
  for (let y = 0; y < 30; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) v.set(-1 + a, y, b, 0x6d7480);
  for (let x = -14; x < 14; x++) for (let y = 30; y < 42; y++) for (let z = 0; z < 2; z++) v.set(x, y, z, x === -14 || x === 13 || y === 30 || y === 41 ? TRIM : col);
  return v;
}
function tires(n0 = 4) { const v = new Vox(); for (const [ox, oz, n] of [[0, 0, n0], [8, 1, n0 - 1], [3, 8, n0 - 2]]) for (let k = 0; k < n; k++) for (let x = 0; x < 7; x++) for (let z = 0; z < 7; z++) { const d = Math.hypot(x - 3, z - 3); if (d <= 3.4 && d >= 1.4) { v.set(ox + x, k * 2, oz + z, 0x26272c); v.set(ox + x, k * 2 + 1, oz + z, k % 2 ? 0xf4f4f0 : 0x303138); } } return v; }
function barrels() { const v = new Vox(); for (const [ox, oz, c] of [[0, 0, 0x2f6fd6], [6, 0, 0xc8463a], [3, 5, 0x3f9a4a]]) for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) if (Math.hypot(x - 2, z - 2) < 2.7) for (let y = 0; y < 8; y++) v.set(ox + x, y, oz + z, y === 2 || y === 6 ? tint(c, 0.75) : c); return v; }
function flagPole(col) { const v = new Vox(); for (let y = 0; y < 44; y++) v.set(0, y, 0, 0xd8dce2); for (let x = 1; x < 12; x++) for (let y = 36; y < 43; y++) v.set(x, y - Math.floor(x / 4), 0, (y + x) % 4 < 2 ? col : 0xffffff); return v; }
function bumpModel(len) {                                                          // dosso giallo e nero attraverso la strada (lungo x)
  const v = new Vox(), L = Math.round(len * 8);
  for (let x = 0; x < L; x++) for (let z = 0; z < 6; z++) { const h = z === 0 || z === 5 ? 1 : 2, c = (x >> 3) % 2 ? 0xf2c230 : 0x2a2b33; for (let y = 0; y < h; y++) v.set(x, y, z, c); }
  return v;
}
function hayBale() { const v = new Vox(); for (let x = 0; x < 10; x++) for (let z = 0; z < 7; z++) for (let y = 0; y < 6; y++) v.set(x, y, z, (x + y) % 4 === 0 ? 0xc8a450 : 0xdcb862); return v; }

/* ============================== TERRENO (cubetti da 25 cm) ============================== */
const padAt = (x, z) => { for (const p of pads) { if (Math.abs(x - p.cx) > p.rad || Math.abs(z - p.cz) > p.rad) continue; const c = Math.cos(p.r), s = Math.sin(p.r), dx = x - p.cx, dz = z - p.cz, a = dx * c - dz * s, b = dx * s + dz * c; if (Math.abs(a) <= p.hw && Math.abs(b) <= p.hd) return [p, a, b]; } return null; };
const addPad = (cx, cz, r, hw, hd, kind) => pads.push({ cx, cz, r, hw, hd, kind, rad: Math.hypot(hw, hd) + 0.5, y: HAS_T ? TY(cx, cz) : 0 });
const SURF_W = X1 - X0, SURF_H = Z1 - Z0, SURF = new Uint8Array(SURF_W * SURF_H);   // terreno per metro: 0 strada/altro, 1 erba, 2 sabbia, 3 terra
function surfRLE() { const out = []; for (let z = 0; z < SURF_H; z++) { let row = '', cur = SURF[z * SURF_W], n = 0; for (let x = 0; x <= SURF_W; x++) { const v = x < SURF_W ? SURF[z * SURF_W + x] : -1; if (v === cur) n++; else { row += cur + ':' + n + ','; cur = v; n = 1; } } out.push(row.slice(0, -1)); } return out.join('|'); }
// superficie liscia delle montagne: una faccetta per cella da 0.5 m, colore da quota e pendenza (erba → erba scura → roccia → neve),
// variazioni ampie e morbide (niente puntinato); un bordo verticale chiude il passaggio verso i cubetti vicini
const SUN = (() => { const y = 20 * Math.PI / 180, d = [0.5, -0.78, -0.38], v = [d[0] * Math.cos(y) + d[2] * Math.sin(y), d[1], -d[0] * Math.sin(y) + d[2] * Math.cos(y)], l = Math.hypot(...v); return v.map(a => -a / l); })();   // verso il sole (come in Godot)
function smoothHills(SM, W, H) {
  const pos = [], col = [], glow = [], hy = (x, z) => G + TY(x, z), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  const mix = (a, b, t) => { const r = (a >> 16) + (((b >> 16) - (a >> 16)) * t), g = ((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * t), bl = (a & 255) + (((b & 255) - (a & 255)) * t); return [r | 0, g | 0, bl | 0]; };
  const quad = (P, rgb) => { for (const p of P) { pos.push(p[0], p[1], p[2]); col.push(rgb[0], rgb[1], rgb[2], 255); for (let a = 0; a < 3; a++) { if (p[a] < mn[a]) mn[a] = p[a]; if (p[a] > mx[a]) mx[a] = p[a]; } } glow.push(0); };
  const sm = (i, j) => i >= 0 && j >= 0 && i < W && j < H && SM[i + j * W] === 1;
  const quadC = PC => { for (const [p, rgb] of PC) { pos.push(p[0], p[1], p[2]); col.push(rgb[0], rgb[1], rgb[2], 255); for (let a = 0; a < 3; a++) { if (p[a] < mn[a]) mn[a] = p[a]; if (p[a] > mx[a]) mx[a] = p[a]; } } glow.push(0); };
  const lerp3 = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
  const hex = v => [v >> 16, (v >> 8) & 255, v & 255], ss = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const TC = new Map();
  const tcol = (x, z) => {                                                          // colore nel vertice: le celle vicine sfumano tra loro
    const key = x * 100003 + z; if (TC.has(key)) return TC.get(key);
    const h = TY(x, z), slope = Math.hypot(TY(x + 0.5, z) - TY(x - 0.5, z), TY(x, z + 0.5) - TY(x, z - 0.5)) / 1.0;
    const n1 = vnoise(x / 7, z / 7, 31), n2 = vnoise(x / 2.5, z / 2.5, 32);
    let c = lerp3(hex(0x5f9a45), hex(0x528a3e), n1);
    c = lerp3(c, hex(0x4a7a38), ss(8, 18, h) * (0.6 + 0.4 * n2));
    c = lerp3(c, lerp3(hex(0x8e8a82), hex(0x7f7a72), n1), ss(0.82, 0.92, slope + (n2 - 0.5) * 0.3));
    c = lerp3(c, lerp3(hex(0xf4f6f8), hex(0xdfe6ee), n2), ss(17.4 + n1 * 4, 17.9 + n1 * 4, h) * (1 - ss(1.3, 1.7, slope)));
    const gx = (TY(x + 0.5, z) - TY(x - 0.5, z)), gz = (TY(x, z + 0.5) - TY(x, z - 0.5)), nl = Math.hypot(gx, 1, gz);
    const lit = (-gx * SUN[0] + SUN[1] - gz * SUN[2]) / nl;                           // versante al sole più chiaro, quello in ombra più scuro
    const k = (0.97 + 0.06 * n2) * (0.78 + 0.3 * Math.min(1, Math.max(0, (lit - 0.35) / 0.6)));
    const out = c.map(v => Math.min(255, Math.round(v * k))); TC.set(key, out); return out;
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (!sm(i, j)) continue;
    const x0 = X0 + i * 0.5, z0 = Z0 + j * 0.5, x1 = x0 + 0.5, z1 = z0 + 0.5;
    const a = hy(x0, z0), b = hy(x0, z1), c = hy(x1, z1), d = hy(x1, z0);
    quadC([[x0, a, z0], [x0, b, z1], [x1, c, z1], [x1, d, z0]].map(p => [p, tcol(p[0], p[2])]));
    const wall = [0x7f, 0x78, 0x6d], low = y => y - 0.75;                           // bordo verso i cubetti (entrambi i versi: nessun buco)
    const edge = (p, q) => { const P = [p, q, [q[0], low(q[1]), q[2]], [p[0], low(p[1]), p[2]]]; quad(P, wall); quad([...P].reverse(), wall); };
    if (!sm(i - 1, j)) edge([x0, a, z0], [x0, b, z1]);
    if (!sm(i + 1, j)) edge([x1, d, z0], [x1, c, z1]);
    if (!sm(i, j - 1)) edge([x0, a, z0], [x1, d, z0]);
    if (!sm(i, j + 1)) edge([x0, b, z1], [x1, c, z1]);
  }
  if (!glow.length) return;
  instances.push({ m: { pos, col, glow, min: mn, max: mx }, ox: 0, oy: 0, oz: 0, x: 0, y: 0, z: 0, r: 0, ns: true });
}
function buildGround() {
  const S = 0.25, g = new Vox();
  const lvl = (X, Z) => { const x = (X + 0.5) * S, z = (Z + 0.5) * S, pd = padAt(x, z); return Math.max(0, Math.round((pd ? pd[0].y : TY(x, z)) * 4)); };   // rilievi: altezza della colonna in cubetti
  const GRASS = [0x5f9a45, 0x5a9443, 0x558d40, 0x6aa64e, 0x8a9a52, 0x94a25a];
  const wet = 0xd6bd85, sand = 0xe8d49a, asph = 0x4b4e57, line = 0xeeeae0, curb = 0xb3ada0, walk = 0xc9c4b6, walk2 = 0xbab5a7, conc = 0xb9b6ad, ballast = 0x8f877c, dirt = 0xb48a5a;
  // montagne: il terreno naturale in quota (erba, roccia, neve) è una superficie liscia a faccette da 0.5 m invece di colonne di cubetti
  // (niente scalini). Strade, marciapiedi, binari, piazzali e spiagge restano a cubetti. NAT: colonna naturale alzata; SM: cella liscia 0.5 m
  const VW = (X1 - X0) * 4, VH = (Z1 - Z0) * 4, NAT = HAS_T ? new Uint8Array(VW * VH) : null, SM = HAS_T ? new Uint8Array((VW >> 1) * (VH >> 1)) : null;
  if (HAS_T) {
    for (let X = X0 * 4; X < X1 * 4; X++) for (let Z = Z0 * 4; Z < Z1 * 4; Z++) {
      const x = (X + 0.5) * S, z = (Z + 0.5) * S;
      if (TY(x, z) < 0.13 || !onLand(x, z) || padAt(x, z)) continue;
      if (roadInfo(x, z, true).d < RW + SW + 0.3 || railDist(x, z) < 2.2 || trackInfo(x, z).d < TW + 1.5 || isBeachSide(x, z) || shoreDist(x, z) < 3) continue;
      NAT[(X - X0 * 4) + (Z - Z0 * 4) * VW] = 1;
    }
    for (let j = 0; j < VH >> 1; j++) for (let i = 0; i < VW >> 1; i++) { const a = 2 * i + 2 * j * VW; if (NAT[a] && NAT[a + 1] && NAT[a + VW] && NAT[a + VW + 1]) SM[i + j * (VW >> 1)] = 1; }
  }
  const smooth = (X, Z) => { const i = (X - X0 * 4) >> 1, j = (Z - Z0 * 4) >> 1; return i >= 0 && j >= 0 && i < VW >> 1 && j < VH >> 1 && SM[i + j * (VW >> 1)] === 1; };
  for (let X = X0 * 4; X < X1 * 4; X++) for (let Z = Z0 * 4; Z < Z1 * 4; Z++) {
    const x = (X + 0.5) * S, z = (Z + 0.5) * S;
    const cell = (X & 3) === 1 && (Z & 3) === 1 ? (X >> 2) - X0 + ((Z >> 2) - Z0) * SURF_W : -1;   // un campione per metro per la mappa dei terreni
    if (!BBOX.some(b => x > b[0] && x < b[2] && z > b[1] && z < b[3])) continue;
    if (!onLand(x, z)) { const sd = shoreDist(x, z); if (sd < 3.5) g.set(X, -2, Z, sd < 1.2 ? 0x6dcfc4 : 0x4cb8b0); continue; }
    const ri = roadInfo(x, z, true), sd = shoreDist(x, z), rd = railDist(x, z), side = ri.sg && !ri.sg.road.bridge && !ri.sg.road.ring, ti = trackInfo(x, z);
    let c;
    if (ri.d < RW) {
      c = asph;
      if (!isJunction(x, z, RW + 2.5) && !ri.sg.road.ring) {
        if (ri.d < 0.13 && Math.floor(ri.along / 2) % 2 === 0) c = line;
        else if (ri.d > RW - 0.55 && ri.d < RW - 0.3) c = 0xd8d4c8;
      }
      if (rd < 1.6) c = rd < 1.25 && rd > 0.6 ? 0x6a6e76 : 0x5a5d66;
    } else if (ri.sg?.road.ring && ri.d < RW + 0.4) c = curb;
    else if (side && ri.d < RW + 0.3) c = curb;
    else if (side && ri.d < RW + SW) c = Math.floor(ri.along / 1.6) % 2 ? walk : walk2;
    else if (rd < 2.0) c = rd < 1.4 ? ballast : 0xa89e8e;
    else if (ti.d < TW + 1.2) {                                                    // pista da rally in terra battuta, con i solchi delle gomme
      c = ti.d > TW ? 0x9a7448 : (Math.abs(ti.d - 1.6) < 0.25 ? 0x9c7448 : dirt);
      if (hash(X >> 1, 3, Z >> 1) < 0.08) c = 0xa88054;
      if (ti.along < 1.5 && ti.d < TW) c = (Math.floor(x * 2) + Math.floor(z * 2)) % 2 ? 0xf4f4f0 : 0x20222a;   // traguardo a scacchi
    }
    else {
      const pd = padAt(x, z);
      if (pd) { const [p, a, b] = pd;
        if (p.kind === 'lot') c = b < -p.hd + 5.2 && (a + p.hw) % 2.75 < 0.2 ? 0xeeeee6 : conc;
        else if (p.kind === 'drive') c = 0xc4c0b4;
        else if (p.kind === 'plaza') c = (Math.floor(a / 1.5) + Math.floor(b / 1.5)) % 2 ? 0xd2cbb8 : 0xc4bca8;
        else c = (Math.floor(a / 1.2) + Math.floor(b / 1.2)) % 2 ? 0xc9c1ae : 0xd6cfbc; }
      else if (isBeachSide(x, z) || sd < 2.2) c = sd < 3 ? wet : sand;
      else if ((LAY ? ti.d < 30 : x < -262) && hash(X >> 3, 7, Z >> 3) < 0.45) c = hash(X >> 1, 8, Z >> 1) < 0.5 ? 0x8a9a52 : 0x94a25a;   // prato secco intorno alla pista
      else { const h = hash(X >> 4, 1, Z >> 4), h2 = hash(X >> 2, 5, Z >> 2);
        c = h < 0.33 ? 0x5f9a45 : h < 0.66 ? 0x5a9443 : 0x558d40; if (h2 < 0.03) c = 0x6aa64e; if (hash(X, 9, Z) < 0.0015) c = pick([0xf2ead0, 0xe8a0b8, 0xf0d060]); }
    }
    if (cell >= 0) SURF[cell] = c === sand || c === wet ? 2 : (ti.d < TW + 1.2 && c !== 0xf4f4f0 && c !== 0x20222a && ri.d >= RW ? 3 : ([0x5f9a45, 0x5a9443, 0x558d40, 0x6aa64e, 0x8a9a52, 0x94a25a].includes(c) ? 1 : 0));
    let lv = 0;
    if (HAS_T && smooth(X, Z)) continue;                                            // coperto dalla superficie liscia
    if (HAS_T && (lv = lvl(X, Z)) > 0) {                                            // colonna alzata: pareti fino al vicino più basso
      const m = Math.min(lvl(X - 1, Z), lvl(X + 1, Z), lvl(X, Z - 1), lvl(X, Z + 1)), grass = GRASS.includes(c);
      if (grass && lv - m >= 3) c = hash(X >> 1, 11, Z >> 1) < 0.5 ? 0x8e8a82 : 0x85817a;   // pendio ripido: roccia
      else if (grass && lv > 72 + hash(X >> 3, 12, Z >> 3) * 16) c = hash(X, 13, Z) < 0.2 ? 0xe2e8ee : 0xf4f6f8;   // sopra i 18-22 m: neve
      else if (grass && lv > 40 && hash(X >> 2, 14, Z >> 2) < 0.35) c = 0x4f7f3c;  // in quota l'erba è più scura
      const wall = grass || c === 0x8e8a82 || c === 0x85817a ? (y => ((y >> 2) + (X >> 3) + (Z >> 3)) % 3 ? 0x7f786d : 0x8c8478) : (() => 0x9a968e);
      for (let y = Math.max(0, m); y < lv; y++) g.set(X, y, Z, wall(y));
    }
    g.set(X, lv, Z, tint(c, 0.85)); g.set(X, 1 + lv, Z, c);
    if (sd < 1.5) for (let y = -3; y < 0; y++) g.set(X, y, Z, wet);
  }
  put(g, S, 0, 0, 0, 0, { noShadow: true, col: 'none', keepY: true, abs: true });
  const last = instances[instances.length - 1]; last.ox = 0; last.oz = 0; last.oy = 0;
  if (HAS_T) smoothHills(SM, VW >> 1, VH >> 1);
  for (let x = X0; x < X1; x += 2) {
    let z0 = null;
    for (let z = Z0; z <= Z1; z += 1) { const l = onLand(x + 1, z + 0.5); if (l && z0 === null) z0 = z; if ((!l || z === Z1) && z0 !== null) { colliders.push({ x: x + 1, y: G - 0.5, z: (z0 + z) / 2, sx: 2, sy: 1, sz: z - z0, r: 0 }); z0 = null; } }
  }
  colliders.push({ x: 40, y: -3.2, z: -20, sx: 1000, sy: 1, sz: 400, r: 0 });
}

/* ============================== PONTI ============================== */
function shoreAlong(p0, p1, fromLand) {
  const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  for (let s = 0; s < L; s += 0.25) { const x = p0[0] + (p1[0] - p0[0]) * s / L, z = p0[1] + (p1[1] - p0[1]) * s / L; if (onLand(x, z) !== fromLand) return [x, z]; }
  return p1;
}
function bridgeAlong(p0, p1, build, widthM, deck = true, extra = 4) {
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), r = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]), c = Math.cos(r), sn = Math.sin(r), ux = Math.sin(r), uz = Math.cos(r);
  const v = build(Math.round(widthM * 8), Math.round(len * 8));
  put(v, HB, (p0[0] + p1[0]) / 2, G - 0.2, (p0[1] + p1[1]) / 2, r, { col: 'none', keepY: true });
  if (!deck) return;
  const a = [p0[0] - ux * extra, p0[1] - uz * extra], b = [p1[0] + ux * extra, p1[1] + uz * extra], L = len + extra * 2, n = Math.ceil(L / 6);
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    colliders.push({ x: +x.toFixed(3), y: G - 0.2, z: +z.toFixed(3), sx: widthM, sy: 0.5, sz: +(L / n + 0.6).toFixed(3), r: +r.toFixed(4) });
    if (t * L > extra + 1 && t * L < L - extra - 1) for (const side of [-1, 1]) colliders.push({ x: +(x + c * (widthM / 2 - 0.3) * side).toFixed(3), y: G + 0.6, z: +(z - sn * (widthM / 2 - 0.3) * side).toFixed(3), sx: 0.3, sy: 1.2, sz: +(L / n + 0.6).toFixed(3), r: +r.toFixed(4) }); }
}
function roadBridge(Wv, Lv) {
  const v = new Vox();
  for (let x = 0; x < Wv; x++) for (let z = -8; z < Lv + 8; z++) {
    const edge = x < 6 || x >= Wv - 6, mid = Math.abs(x - Wv / 2) < 1;
    v.set(x, 0, z, 0x9a968e); v.set(x, 1, z, edge ? 0xc9c4b6 : (mid && (z >> 4) % 2 === 0 ? 0xeeeae0 : (x === 8 || x === Wv - 9 ? 0xd8d4c8 : 0x4b4e57)));
    if (x < 2 || x >= Wv - 2) for (let y = 2; y < 8; y++) v.set(x, y, z, y === 7 ? 0xe4e0d6 : 0xc8c4ba);
  }
  for (let z = 24; z < Lv - 8; z += 120) for (const xx of [1, Wv - 2]) { for (let y = 8; y < 44; y++) v.set(xx, y, z, 0x8a8f98); for (let k = 0; k < 8; k++) v.set(xx + (xx < 4 ? k : -k), 44, z, 0x8a8f98); v.set(xx + (xx < 4 ? 7 : -7), 43, z, 0xfff2c0); }
  for (let z = 40; z < Lv - 10; z += 96) for (let x = 8; x < Wv - 8; x++) for (let y = -42; y < 0; y++) if (x < 22 || x > Wv - 23) for (let d = 0; d < 6; d++) v.set(x, y, z + d, y === -1 ? 0x8a867e : 0xb0aca4);
  return v;
}
function railBridge(Wv, Lv) {                                                      // due binari affiancati, travate rosse ai lati
  const v = new Vox(), mid = Wv / 2, rails = [mid - 17.6 - 5.5, mid - 17.6 + 5.5, mid + 17.6 - 5.5, mid + 17.6 + 5.5].map(Math.round);
  for (let x = 0; x < Wv; x++) for (let z = 0; z < Lv; z++) { v.set(x, 0, z, 0x7a7266); if (rails.includes(x)) v.set(x, 1, z, 0xc0c4cc); else if (z % 5 === 0 && x > 3 && x < Wv - 4 && Math.abs(x - mid) > 3) v.set(x, 1, z, 0x5a4030); }
  for (let z = 0; z < Lv; z++) for (const x of [0, Wv - 1]) { const y = 2 + Math.round(Math.abs(Math.sin(z / 48 * Math.PI)) * 22); v.set(x, y, z, 0xb8463a); v.set(x, 2, z, 0xb8463a); if (z % 48 === 0 || z % 48 === 24) for (let yy = 2; yy < y; yy++) v.set(x, yy, z, 0xb8463a); }
  for (let z = 40; z < Lv; z += 96) for (let x = 4; x < Wv - 4; x++) for (let y = -42; y < 0; y++) for (let d = 0; d < 6; d++) v.set(x, y, z + d, 0xb0aca4);
  return v;
}
for (const r of LAY ? ROADS : ['BR', 'BRC'].map(roadBy)) {                       // ponti stradali: dalla riva di un'isola all'altra
  let inW = false, s0 = 0;
  for (let s = 0; s <= r.len; s += 0.5) { const p = at(r, s), w = !onLand(p.x, p.z); if (w && !inW) { inW = true; s0 = s; } if ((!w || s + 0.5 > r.len) && inW) { inW = false; if (s - s0 > 10) { const a = at(r, s0 - 1.5), b = at(r, s + 1.5); bridgeAlong([a.x, a.z], [b.x, b.z], roadBridge, 11.5, true, 3); } } }
}
for (const { P } of LINES) { let inW = false, i0 = 0;                              // ponti ferroviari lungo la linea centrale (doppio binario)
  for (let i = 0; i < P.length; i++) { const w = !onLand(P[i][0], P[i][1]); if (w && !inW) { inW = true; i0 = i; } if (!w && inW) { inW = false; if (i - i0 > 3) { const a = P[Math.max(0, i0 - 1)], b = P[i]; const ux = b[0] - a[0], uz = b[1] - a[1], l = Math.hypot(ux, uz); bridgeAlong([a[0] - ux / l * 1.5, a[1] - uz / l * 1.5], [b[0] + ux / l * 1.5, b[1] + uz / l * 1.5], railBridge, 9.4, false); } } } }

/* ============================== SOPRAELEVATA (città C) ============================== */
if (roadBy('EL')) { const r = roadBy('EL'), STEP = 1.5;
  for (let s = 0; s < r.len - 0.01; s += STEP) {
    const s1 = Math.min(r.len, s + STEP), a = at(r, s), b = at(r, s1), h0 = elevAt(r, s), h1 = elevAt(r, s1), hm = (h0 + h1) / 2;
    if (hm < 0.02) continue;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, yaw = Math.atan2(b.x - a.x, b.z - a.z), len = Math.hypot(b.x - a.x, b.z - a.z), pitch = -Math.atan2(h1 - h0, len);
    colliders.push({ x: +mx.toFixed(3), y: +(G + hm - 0.25).toFixed(3), z: +mz.toFixed(3), sx: 9.4, sy: 0.5, sz: +(len + 0.25).toFixed(3), r: +yaw.toFixed(4), p: +pitch.toFixed(4) });
    for (const sd of [-1, 1]) colliders.push({ x: +(mx + Math.cos(yaw) * 4.6 * sd).toFixed(3), y: +(G + hm + 0.6).toFixed(3), z: +(mz - Math.sin(yaw) * 4.6 * sd).toFixed(3), sx: 0.3, sy: 1.2, sz: +(len + 0.25).toFixed(3), r: +yaw.toFixed(4), p: +pitch.toFixed(4) });
    if (Math.round(s / STEP) % 6 === 3 && hm > 2.5) {                             // piloni
      const pv = new Vox(), ph = Math.floor((hm - 0.4) * 8); for (let x = 0; x < 10; x++) for (let z = 0; z < 8; z++) for (let y = 0; y < ph; y++) pv.set(x, y, z, y > ph - 3 ? 0x8a867e : 0xb0aca4);
      for (const sd of [-1, 1]) { const px = mx + Math.cos(yaw) * 2.6 * sd, pz = mz - Math.sin(yaw) * 2.6 * sd; if (roadInfo(px, pz, true).d < RW + 0.6) continue; put(pv, HB, px, G, pz, yaw, { col: [-0.6, 0, -0.5, 0.6, hm, 0.5] }); }
    }
  }
}

/* ============================== BINARI E STAZIONI ============================== */
for (const [i, s] of railSegs.entries()) {
  if (railWater[i]) continue;
  const [x0, z0, x1, z1] = s, len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.3) continue;
  const v = new Vox(); for (let z = -1; z < len * 8 + 1; z++) for (let x = 0; x < 24; x++) { if (z % 5 === 0 && x > 1 && x < 22) v.set(x, 0, z, 0x5a4030); if (x === 6 || x === 17) v.set(x, 1, z, 0xc0c4cc); }
  put(v, HB, (x0 + x1) / 2, G, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0), { col: 'none', noShadow: true });
}
function station(k, sx, sz, label_) {
  let best = null, bi = 0, bd = 1e9;
  railSegs.forEach((q, i) => { if (railWater[i]) return; const d = segDist(sx, sz, ...q)[0]; if (d < bd) { bd = d; bi = i; } });
  const sg = railSegs[bi], nx = -(sg[3] - sg[1]), nz = sg[2] - sg[0], nl = Math.hypot(nx, nz), [, t] = segDist(sx, sz, ...sg), px0 = sg[0] + (sg[2] - sg[0]) * t, pz0 = sg[1] + (sg[3] - sg[1]) * t;
  for (const sd of [1, -1]) {
    const px = px0 + nx / nl * 4.3 * sd, pz = pz0 + nz / nl * 4.3 * sd;
    let other = 1e9; railSegs.forEach((q, i) => { if (Math.abs(i - bi) > 4 && Math.abs(i - bi) < railSegs.length - 4) other = Math.min(other, segDist(px, pz, ...q)[0]); });
    const score = Math.min(shoreDist(px, pz) + 1, roadInfo(px, pz, true).d - 2, other - 1);
    if (!best || score > best.score) best = { px, pz, score, r: Math.atan2(sg[2] - sg[0], sg[3] - sg[1]) - Math.PI / 2 + (sd < 0 ? Math.PI : 0) };
  }
  const v = new Vox(), L = 16 * 8, Wp = 4 * 8;
  for (let x = 0; x < L; x++) for (let z = 0; z < Wp; z++) { v.set(x, 0, z, z > Wp - 3 ? 0xf2c230 : 0xbdb7ab); v.set(x, 1, z, z > Wp - 3 ? 0xf2c230 : (x >> 3) % 2 ? 0xcdc7bb : 0xc4beb2); }
  for (let x = 6; x < L - 6; x += 20) for (let y = 2; y < 26; y++) for (let a = 0; a < 2; a++) v.set(x + a, y, 6, 0xe8e8e8);
  for (let x = 2; x < L - 2; x++) for (let z = 0; z < Wp; z++) v.set(x, 26, z, z % 4 === 0 ? 0x2a6a7a : 0x3a8a9a);
  for (let x = 30; x < 50; x++) for (let y = 2; y < 20; y++) for (let z = 1; z < 10; z++) if (x === 30 || x === 49 || z === 1 || z === 9) v.set(x, y, z, y > 8 && y < 16 && (x % 5 !== 0) && z === 9 ? GLASS : 0xd8c8a8);
  put(v, HB, best.px, G, best.pz, best.r, { col: [-8, 0, -2, 8, 0.25, 2] });
  occupyRot(best.px, best.pz, 9, 3, best.r);
  mark('station_' + k, best.px, best.pz, best.r); label(label_, best.px + Math.sin(best.r) * 2.05, G + 2.9, best.pz + Math.cos(best.r) * 2.05, best.r, 1.3);
}
LINES.forEach((L, li) => {                                                         // tre stazioni per linea (la prima linea: station_A/B/C, le altre: station_A2...)
  const P = L.P, sfx = li ? String(li + 1) : '', nm = li ? ' ' + (li + 1) : '';
  const place = LAY ? (LAY.places || []).filter(p => p.kind === 'station').map(p => { let d = 1e9; for (const q of P) d = Math.min(d, Math.hypot(q[0] - p.x, q[1] - p.z)); return { p, d }; }).filter(o => o.d < 30).sort((a, b) => a.d - b.d)[0]?.p : null;
  const sa = LAY ? (place || { x: P[Math.floor(P.length / 2)][0], z: P[Math.floor(P.length / 2)][1] }) : { x: 34, z: 16 };
  station('A' + sfx, sa.x, sa.z, 'STAZIONE' + nm); station('B' + sfx, ...L.far[0], (L.closed ? 'STAZIONE NORD' : 'STAZIONE EST') + nm); station('C' + sfx, ...L.far[1], (L.closed ? 'STAZIONE SUD' : 'STAZIONE OVEST') + nm);
});

/* ============================== NEGOZI, CASE E PALAZZI LUNGO LE STRADE ============================== */
let houses = 0, shops = 0, towers = 0;
const front = r => [Math.sin(r), Math.cos(r)];
// porte in cui si entra (interni a parte): case → abitazione, palazzi → uffici, locali → bar
const BAR_NAMES = ['BAR', 'DINER', 'CAFFÈ', 'PIZZA', 'GELATI', 'SUSHI', 'PUB'];
function addDoor(type, cx, cz, r, hd, off) {
  const [fx, fz] = front(r), x = cx + Math.cos(r) * off + fx * (hd + 0.45), z = cz - Math.sin(r) * off + fz * (hd + 0.45);
  doors.push({ type, v: doors.length % 3, x: +x.toFixed(2), y: +(G + (HAS_T ? TY(x, z) : 0)).toFixed(2), z: +z.toFixed(2), rot: +r.toFixed(4) });
}
function decorShop(cx, cz, r, hw, hd, lot, o, name) {
  const [fx, fz] = front(r), rx = Math.cos(r), rz = -Math.sin(r);
  if (lot) {
    const bx = cx + fx * (hd + 0.9) + rx * (hw - 1.4), bz = cz + fz * (hd + 0.9) + rz * (hw - 1.4);
    put(MD.bench(), 1 / 16, bx, G, bz, r, { col: 'none' });
    props.push({ kind: 'bin', x: +(cx + fx * (hd + 0.8) - rx * (hw - 0.6)).toFixed(2), z: +(cz + fz * (hd + 0.8) - rz * (hw - 0.6)).toFixed(2), rot: r });
    if (rnd() < 0.55) { const px = cx + fx * (hd + lot - 0.8) + rx * (hw + 0.2), pz = cz + fz * (hd + lot - 0.8) + rz * (hw + 0.2);
      if (roadInfo(px, pz).d > RW + 0.6) { put(pylon(o.sign), HB, px, G, pz, r, { col: [-0.2, 0, -0.2, 0.2, 5, 0.2] }); label(name, px + fx * 0.3, G + 4.5, pz + fz * 0.3, r, 1.2); } }
  }
  const dx = cx - fx * (hd + 1.4) + rx * (hw - 1.5), dz = cz - fz * (hd + 1.4) + rz * (hw - 1.5);
  if (footFree(dx, dz, 1, 0.6, r, 0, RW + 1)) { put(MD.dumpster(pick([0x3f7a4a, 0x2f5f9e, 0x6d7480])), 1 / 32, dx, G, dz, r, { col: [-0.9, 0, -0.55, 0.9, 1.4, 0.55] }); occupyRot(dx, dz, 1, 0.6, r); }
  if (name === 'USATO' || name === 'GOMME') { const tx = cx + fx * (hd + 1) - rx * (hw + 1.2), tz = cz + fz * (hd + 1) - rz * (hw + 1.2); if (footFree(tx, tz, 1, 1, r, 0, RW + 1)) { put(tires(), HB, tx, G, tz, r, { col: 'none' }); put(barrels(), HB, tx - fx * 1.5, G, tz - fz * 1.5, r, { col: 'none' }); } }
  if (['DINER', 'GELATI', 'BAR', 'PIZZA', 'CAFFÈ', 'SUSHI'].includes(name)) for (let k = 0; k < 2; k++) { const px = cx + fx * (hd + 1.6) - rx * (hw + 1.8 + k * 2.4), pz = cz + fz * (hd + 1.6) - rz * (hw + 1.8 + k * 2.4); if (footFree(px, pz, 1, 1, r, 0, RW + 1)) { put(picnic(pick([0xe8302a, 0x2a8ad8, 0x22a68a])), HB, px, G, pz, 0, { col: 'none' }); occupy(px - 1, pz - 1, px + 1, pz + 1); } }
  if (name === 'AUTO') for (let k = 0; k <= 4; k++) { const px = cx + fx * (hd + lot) + rx * (-hw + k * hw / 2), pz = cz + fz * (hd + lot) + rz * (-hw + k * hw / 2); if (roadInfo(px, pz).d > RW + 0.6) put(flagPole(pick([0xe8302a, 0x2f5f9e, 0xf2c230])), HB, px, G, pz, r, { col: 'none' }); }
}
function placeOn(road, s, side, kind, o, name, mk) {
  const p = at(road, s), nx = -p.dz * side, nz = p.dx * side, r = Math.atan2(-nx, -nz);
  const W = o.w, D = o.d + (o.porch ? 1.25 : 0), lot = kind === 'shop' && o.lot ? 8 : 0;
  const set = kind === 'tower' ? RW + SW + 0.8 + (o.plaza ? 3 : 0) + D / 2 : kind === 'shop' ? RW + SW + 0.6 + lot + D / 2 : RW + SW + 2 + D / 2 + rnd() * 0.8;
  const cx = p.x + nx * set, cz = p.z + nz * set, hw = W / 2, hd = D / 2;
  if (!footFree(cx, cz, hw, hd, r, kind === 'tower' ? 0.5 : 0.8, kind === 'tower' ? RW + SW : RW + 1.5)) return null;
  const lx = p.x + nx * (RW + SW + 0.6 + lot / 2), lz = p.z + nz * (RW + SW + 0.6 + lot / 2);
  if (lot && !footFree(lx, lz, hw + 1.2, lot / 2 - 0.2, r, 0, RW + SW + 0.2)) return null;
  const h = house(o); put(h.v, HB, cx, G, cz, r, { col: [-hw, 0, -hd, hw, h.height, hd], h: o.wall }); occupyRot(cx, cz, hw + 0.6, hd + 0.6, r);
  { const type = kind === 'house' ? 'home' : kind === 'tower' ? 'office' : BAR_NAMES.includes(name) ? 'bar' : null; if (type) addDoor(type, cx, cz, r, hd, ((o.doorAt ?? 0.5) - 0.5) * W); }
  const [fx, fz] = front(r);
  if (lot) { addPad(lx, lz, r, hw + 1.2, lot / 2, 'lot'); occupyRot(lx, lz, hw + 1.2, lot / 2, r);
    const rx = Math.cos(r), rz = -Math.sin(r);
    for (let a = -hw - 1.2 + 1.375; a < hw + 1.2 - 1; a += 2.75) parking.push({ x: +(lx + rx * a - fx * (lot / 2 - 2.6)).toFixed(2), z: +(lz + rz * a - fz * (lot / 2 - 2.6)).toFixed(2), rot: +(r + Math.PI).toFixed(4), lot: true }); }
  else if (kind === 'tower') { const dl = set - D / 2 - RW - SW; if (dl > 0.4) { addPad(cx + fx * (hd + dl / 2), cz + fz * (hd + dl / 2), r, hw + 0.5, dl / 2, 'plaza'); occupyRot(cx + fx * (hd + dl / 2), cz + fz * (hd + dl / 2), hw + 0.5, dl / 2, r); } }
  else { const dr = Math.cos(r), dz2 = -Math.sin(r), off = (o.doorAt - 0.5) * W, dl = set - D / 2 - RW - SW;
    addPad(cx + dr * off + fx * (hd + dl / 2), cz + dz2 * off + fz * (hd + dl / 2), r, 0.6, dl / 2, 'path');
    if (kind === 'house') { props.push({ kind: 'mailbox', x: +(cx + fx * (hd + dl - 0.4) + dr * (off + 1.2)).toFixed(2), z: +(cz + fz * (hd + dl - 0.4) + dz2 * (off + 1.2)).toFixed(2), rot: r });
      const px = cx + dr * (hw + 1.8), pz = cz + dz2 * (hw + 1.8);
      if (rnd() < 0.45 && footFree(px + fx * 1, pz + fz * 1, 1.2, hd + 1, r, 0, RW + SW)) { addPad(px + fx * (dl / 2 + 0.5), pz + fz * (dl / 2 + 0.5), r, 1.3, hd + dl / 2 + 0.5, 'drive'); occupyRot(px + fx * 1, pz + fz * 1, 1.3, hd + 1, r); parking.push({ x: +(px + fx * (hd * 0.4)).toFixed(2), z: +(pz + fz * (hd * 0.4)).toFixed(2), rot: +r.toFixed(4) }); }
      if (rnd() < 0.3) { const bx = cx - fx * (hd + 2.5), bz = cz - fz * (hd + 2.5); if (footFree(bx, bz, hw, 0.3, r, 0, RW + SW)) { put(fence(W), HB, bx, G, bz, r, { col: [-hw, 0, -0.1, hw, 1.4, 0.1] }); occupyRot(bx, bz, hw, 0.4, r); } } } }
  if (name) { const sy = G + h.signY; label(name, cx + fx * (hd + 0.14), sy, cz + fz * (hd + 0.14), r, o.front ? 1.5 : 1.2); }
  if (mk) mark(mk, cx + fx * (hd + 1.6), cz + fz * (hd + 1.6), r);
  if (kind === 'shop') { decorShop(cx, cz, r, hw, hd, lot, o, name); shops++; } else if (kind === 'tower') { towers++; if (name) decorShop(cx, cz, r, hw, hd, 0, o, name); } else houses++;
  return { cx, cz, r, hw, hd };
}
function shopStyle() {
  const st = rnd(), wall = pick(WALLS), sign = pick(SIGNS);
  const base = { w: 10 + Math.floor(rnd() * 5), d: 8 + Math.floor(rnd() * 2), wall, roof: 0x8a8f98, door: pick([0x2a5ad8, 0x3f7360, 0x8a4a2e, 0x2a2b33]), sign, shop: true, lot: rnd() < 0.7, doorAt: 0.5, ac: true, vent: rnd() < 0.5 };
  if (st < 0.45) Object.assign(base, { flat: true, front: 12, stepped: rnd() < 0.4 });
  else if (st < 0.75) Object.assign(base, { flat: true, front: 8, awning: pick([0xc8283a, 0x2f7a5a, 0x2f5f9e, 0xd08a2a]) });
  else Object.assign(base, { metal: true, low: true, roof: pick([0x8a8f98, 0x6d7480, 0x4f6d5c]), siding: true });
  return base;
}
const towerStyle = shop => ({ w: 12 + Math.floor(rnd() * 7), d: 9 + Math.floor(rnd() * 4), floors: rnd() < 0.5 ? 2 : 3, wall: pick(DECO), roof: pick([0x9aa0aa, 0x8a8f98, 0xb8b4ac]), band: pick([TRIM, 0x7fb8c8, 0xe8a0a0, 0x9ad0b0]), flat: true, ac: true, vent: rnd() < 0.6, tank: rnd() < 0.35, balcony: rnd() < 0.6, shop, sign: shop ? pick(SIGNS) : undefined, awning: shop && rnd() < 0.5 ? pick([0xc8283a, 0x2f7a5a, 0x2f5f9e]) : undefined, door: pick([0x2a5ad8, 0x3f7360, 0x2a2b33]), doorAt: 0.5, plaza: rnd() < 0.4 });
const houseStyle = (cx, cz) => ({ w: 7 + Math.floor(rnd() * 4), d: 6.5 + Math.floor(rnd() * 3), wall: pick(WALLS), roof: pick(ROOFS), porch: rnd() < 0.45, chimney: rnd() < 0.2, flat: rnd() < 0.12, metal: rnd() < 0.25, siding: rnd() < 0.4, ac: true, doorAt: 0.3 + rnd() * 0.4, door: pick([0x8a4a2e, 0x2a5ad8, 0x3f7360, 0xc8463a, 0xf4f1ea]), stilts: shoreDist(cx, cz) < 14 && rnd() < 0.5 });
function placeNear(road, frac, side, kind, o, name, mk) { const s0 = roadBy(road).len * frac; for (const sd of [side, -side]) for (let k = 0; k < 24; k++) { const res = placeOn(roadBy(road), s0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2.5, sd, kind, o, name, mk); if (res) return res; } if (!o.alt) console.log('NON PIAZZATO', name); return null; }

const SPECIAL = {
  OSPEDALE: [{ w: 16, d: 11, flat: true, front: 10, wall: 0xffffff, roof: 0xb8bcc6, door: 0x8fbcd6, sign: 0xe8302a, ac: true, shop: true, lot: true, doorAt: 0.5 }, 'hospital_door'],
  POLIZIA: [{ w: 14, d: 10, flat: true, front: 10, wall: 0xf2f4f8, roof: 0x8a8f98, door: 0x2a5ad8, sign: 0x2a5ad8, ac: true, shop: true, lot: true, doorAt: 0.5 }, 'police_door'],
  BAR: [{ w: 12, d: 9, flat: true, front: 8, wall: 0x6a4a3e, roof: 0x4a3a30, door: 0x2b2522, awning: 0xc8283a, sign: 0x1b1c20, shop: true, lot: true, doorAt: 0.5 }, 'bar_door'],
  FRUTTA: [{ w: 11, d: 8, flat: true, front: 8, wall: 0xcdeccb, roof: 0x3f7360, awning: 0x3f9a4a, sign: 0x3f9a4a, shop: true, lot: false, doorAt: 0.5 }, 'fruit_shop'],
  MOTEL: [{ w: 16, d: 8, wall: 0xf0d0b0, roof: 0xa0503a, porch: true, sign: 0x2f5f9e, shop: true, lot: false, doorAt: 0.5 }, 'hotel_door'],
  ARMERIA: [{ w: 9, d: 7, flat: true, front: 9, wall: 0x3a4a5a, roof: 0x2a2b33, sign: 0xd83a2e, door: 0x1b1c20, shop: true, lot: false, doorAt: 0.5 }, 'armory'],
};
// un edificio vicino al punto scelto nell'editor: sulla strada più vicina, dal lato del punto (o di fronte se non c'è posto)
function placeNearPoint(x, z, kind, o, name, mk) {
  const ri = roadInfo(x, z);
  if (!ri.sg || ri.d > 40) { console.log('LONTANO DALLE STRADE', name || kind, x, z); return null; }
  const [ax, az, bx, bz] = ri.sg.s, side = (bx - ax) * (z - az) - (bz - az) * (x - ax) > 0 ? 1 : -1;
  for (const sd of [side, -side]) for (let k = 0; k < 24; k++) { const res = placeOn(ri.sg.road, ri.along + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2.5, sd, kind, { ...o }, name, mk); if (res) return res; }
  console.log('NON PIAZZATO', name || kind, x, z); return null;
}
const BUILD_KINDS = ['CASA', 'PALAZZO'];
if (LAY) {
  for (const p of LAY.places || []) {
    const k = p.kind;
    if (SPECIAL[k]) placeNearPoint(p.x, p.z, 'shop', SPECIAL[k][0], k, SPECIAL[k][1]);
    else if (k === 'CASA') placeNearPoint(p.x, p.z, 'house', houseStyle(p.x, p.z), null);
    else if (k === 'PALAZZO') placeNearPoint(p.x, p.z, 'tower', towerStyle(!!p.name), p.name || null);
    else if (k === 'tower') { if (footFree(p.x, p.z, 3, 3, 0, 0.5)) { put(waterTower(), HB, p.x, G, p.z, 0, { col: [-2.5, 0, -2.5, 2.5, 16, 2.5] }); occupy(p.x - 3.5, p.z - 3.5, p.x + 3.5, p.z + 3.5); if (p.name) label(p.name, p.x, G + 13.6, p.z + 2.62, 0, 1.1, '#1f4f5a'); } }
    else if (k === k.toUpperCase() && /[A-ZÀ-Ù]/.test(k)) placeNearPoint(p.x, p.z, 'shop', shopStyle(), k);      // qualsiasi altro negozio, col nome scelto
  }
  if (markers.police_door) { const p = markers.police_door; const [fx, fz] = front(p.rot); mark('spawn', p.x + fx * 2.5, p.z + fz * 2.5, p.rot); }
  const sp = (LAY.places || []).find(p => p.kind === 'spawn');
  if (sp) mark('spawn', sp.x, sp.z, 0);
  if (!markers.spawn) { const r = ROADS[0], q = at(r, r.len / 2); mark('spawn', q.x - q.dz * (RW + 1), q.z + q.dx * (RW + 1), 0); }
} else { { const H = { w: 16, d: 11, flat: true, front: 10, wall: 0xffffff, roof: 0xb8bcc6, door: 0x8fbcd6, sign: 0xe8302a, ac: true, shop: true, lot: true, doorAt: 0.5 }; for (const [rd, fr] of [['A3', 0.72], ['A2', 0.5], ['A4', 0.3], ['A2', 0.25], ['A1', 0.15]]) if (placeNear(rd, fr, 1, 'shop', { ...H, alt: true }, 'OSPEDALE', 'hospital_door')) break; if (!markers.hospital_door) console.log('NON PIAZZATO OSPEDALE'); }
placeNear('A1', 0.58, -1, 'shop', { w: 14, d: 10, flat: true, front: 10, wall: 0xf2f4f8, roof: 0x8a8f98, door: 0x2a5ad8, sign: 0x2a5ad8, ac: true, shop: true, lot: true, doorAt: 0.5 }, 'POLIZIA', 'police_door');
placeNear('A1', 0.3, 1, 'shop', { w: 12, d: 9, flat: true, front: 8, wall: 0x6a4a3e, roof: 0x4a3a30, door: 0x2b2522, awning: 0xc8283a, sign: 0x1b1c20, shop: true, lot: true, doorAt: 0.5 }, 'BAR', 'bar_door');
placeNear('A1', 0.42, -1, 'shop', { w: 11, d: 8, flat: true, front: 8, wall: 0xcdeccb, roof: 0x3f7360, awning: 0x3f9a4a, sign: 0x3f9a4a, shop: true, lot: false, doorAt: 0.5 }, 'FRUTTA', 'fruit_shop');
placeNear('A4', 0.5, 1, 'shop', { w: 16, d: 8, wall: 0xf0d0b0, roof: 0xa0503a, porch: true, sign: 0x2f5f9e, shop: true, lot: false, doorAt: 0.5 }, 'MOTEL', 'hotel_door');
placeNear('A1', 0.78, 1, 'shop', { w: 9, d: 7, flat: true, front: 9, wall: 0x3a4a5a, roof: 0x2a2b33, sign: 0xd83a2e, door: 0x1b1c20, shop: true, lot: false, doorAt: 0.5 }, 'ARMERIA', 'armory');
{ const p = markers.police_door; const [fx, fz] = front(p.rot); mark('spawn', p.x + fx * 2.5, p.z + fz * 2.5, p.rot); }
for (const [x, z] of [[-22, 14], [-30, 18], [-18, -26], [20, -24], [-40, -26]]) if (footFree(x, z, 3, 3, 0, 0.5)) { put(waterTower(), HB, x, G, z, 0, { col: [-2.5, 0, -2.5, 2.5, 16, 2.5] }); occupy(x - 3.5, z - 3.5, x + 3.5, z + 3.5); label('PORTO SOLE', x, G + 13.6, z + 2.62, 0, 1.1, '#1f4f5a'); break; }
}
const AUTO = LAY ? { buildings: true, trees: true, beach: true, boats: true, ...(LAY.auto || {}) } : { buildings: true, trees: true, beach: true, boats: true };

const SHOP_NAMES = ['BANCA', 'FARMACIA', 'BARBIERE', 'GIOIELLI', 'PEGNI', 'USATO', 'PESCE', 'PIZZA', 'GELATI', 'DINER', 'SURF', 'ESCHE', 'LAVANDERIA', 'MERCATO', 'CAFFÈ', 'NOLEGGIO', 'AUTO', 'GOMME', 'FIORI', 'TATTOO'];
const CITY_NAMES = ['HOTEL', 'CINEMA', 'SUSHI', 'MODA', 'LIBRI', 'TEATRO', 'BANCA', 'PALESTRA', 'MUSICA', 'UFFICI', 'CAFFÈ', 'RADIO', 'SCARPE', 'GIOCHI'];
let shopName = 0, cityName = 0;
for (const road of AUTO.buildings ? ROADS : []) {
  if (road.bridge && !road.city || road.ring || road.elev) continue;
  for (const side of [-1, 1]) for (let s = 8; s < road.len - 8;) {
    const p = at(road, s);
    if (road.city) {                                                               // città C: palazzi a 2-3 piani, negozi al piano terra
      const shop = rnd() < 0.55, o = towerStyle(shop), nm = shop ? CITY_NAMES[cityName % CITY_NAMES.length] : null;
      let res = placeOn(road, s, side, 'tower', o, nm);
      if (!res) { o.w = 10; o.d = 8; o.plaza = false; res = placeOn(road, s, side, 'tower', o, nm); }
      if (res) { if (shop) cityName++; s += o.w + 1.5 + rnd() * 2; } else s += 3;
      continue;
    }
    const isShop = road.shops ? rnd() < 0.75 : rnd() < 0.12, nm = SHOP_NAMES[shopName % SHOP_NAMES.length];
    const o = isShop ? shopStyle() : houseStyle(p.x, p.z);
    if (isShop && nm === 'AUTO') o.lot = true;
    let res = placeOn(road, s, side, isShop ? 'shop' : 'house', o, isShop ? nm : null);
    if (!res && isShop && o.lot && nm !== 'AUTO') { o.lot = false; res = placeOn(road, s, side, 'shop', o, nm); }
    if (!res && isShop) { o.w = 9; o.d = 7; res = placeOn(road, s, side, 'shop', o, nm); }
    if (!res && !isShop) { o.w = 6.5; o.d = 5.5; o.porch = false; res = placeOn(road, s, side, 'house', o, null); }
    if (res) { if (isShop) shopName++; s += o.w + 2.5 + rnd() * 3; } else s += 3;
  }
}
const facing = (x, z) => { const ri = roadInfo(x, z), [ax, az, bx, bz] = ri.sg.s, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.atan2(ax + dx * t - x, az + dz * t - z); };
for (let x = X0 + 10; x < X1 - 10 && AUTO.buildings; x += 4) for (let z = Z0; z < Z1; z += 4) {
  const cx = x + rnd() * 2, cz = z + rnd() * 2, ri = roadInfo(cx, cz); if (ri.d > 30 || ri.d < 14 || !onLand(cx, cz) || (LAY ? trackInfo(cx, cz).d < 25 : cx < -262)) continue;
  const city = LAY ? !!ri.sg?.road.city : onC(cx, cz), o = city ? towerStyle(false) : houseStyle(cx, cz), r = facing(cx, cz), hw = o.w / 2, hd = (o.d + (o.porch ? 1.25 : 0)) / 2;
  if (!footFree(cx, cz, hw, hd, r, 1.0)) continue;
  const h = house(o); put(h.v, HB, cx, G, cz, r, { col: [-hw, 0, -hd, hw, h.height, hd], h: o.wall }); occupyRot(cx, cz, hw + 0.8, hd + 0.8, r); if (city) towers++; else houses++;
  addDoor(city ? 'office' : 'home', cx, cz, r, hd, ((o.doorAt ?? 0.5) - 0.5) * o.w);
  if (!city && rnd() < 0.35) { const [fx, fz] = front(r), bx = cx - fx * (hd + 2), bz = cz - fz * (hd + 2); if (footFree(bx, bz, hw, 0.3, r, 0)) { put(fence(o.w), HB, bx, G, bz, r, { col: [-hw, 0, -0.1, hw, 1.4, 0.1] }); occupyRot(bx, bz, hw, 0.4, r); } }
}

/* ============================== PISTA DA RALLY: salti, dune, gomme, balle di fieno, arco di partenza ============================== */
function slopeCol(cx, cz, yaw, len, h0, h1, width) {                               // rampa inclinata (collisione)
  const pitch = -Math.atan2(h1 - h0, len);
  colliders.push({ x: +cx.toFixed(3), y: +(G + (h0 + h1) / 2 - 0.15).toFixed(3), z: +cz.toFixed(3), sx: width, sy: 0.3, sz: +(Math.hypot(len, h1 - h0) + 0.05).toFixed(3), r: +yaw.toFixed(4), p: +pitch.toFixed(4) });
}
if (TRACK.length) { // salti: rampa di legno che sale (poi si vola)
  for (const f of [0.2, 0.58]) {
    const p = trackAt(TRACK_LEN * f), yaw = Math.atan2(p.dx, p.dz), LEN = 6, H = 1.5, v = new Vox(), Wv = 64, Lv = LEN * 8;
    for (let z = 0; z < Lv; z++) { const top = Math.floor(z / Lv * H * 8); for (let x = 0; x < Wv; x++) for (let y = 0; y <= top; y++) v.set(x, y, z, y === top ? ((z >> 2) % 2 ? 0xa87a4a : 0x9a6e40) : 0x7a5636); }
    for (let x = 0; x < Wv; x += 8) for (let y = 0; y < 3; y++) v.set(x, Math.floor(H * 8) + y, Lv - 1, (x >> 3) % 2 ? 0xe8302a : 0xf4f4f0);
    put(v, HB, p.x, G, p.z, yaw, { col: 'none' });
    slopeCol(p.x, p.z, yaw, LEN, 0, H, 7.6);
    colliders.push({ x: +(p.x + p.dx * (LEN / 2 - 0.15)).toFixed(3), y: +(G + H / 2).toFixed(3), z: +(p.z + p.dz * (LEN / 2 - 0.15)).toFixed(3), sx: 7.6, sy: H, sz: 0.3, r: +yaw.toFixed(4) });
    label('SALTO', p.x - p.dx * 4 + p.dz * 4.5, G + 1.4, p.z - p.dz * 4 - p.dx * 4.5, yaw + Math.PI, 0.9, '#f2c230');
  }
  // dune: gobbe di sabbia una dietro l'altra
  for (const [f, n] of [[0.38, 4], [0.8, 5]]) for (let k = 0; k < n; k++) {
    const p = trackAt(TRACK_LEN * f + k * 11), yaw = Math.atan2(p.dx, p.dz), LEN = 8, H = 1.0, v = new Vox(), Wv = 40, Lv = LEN * 4;
    for (let z = 0; z < Lv; z++) { const top = Math.round((1 - Math.cos(z / (Lv - 1) * Math.PI * 2)) / 2 * H * 4); for (let x = 0; x < Wv; x++) for (let y = 0; y <= top; y++) v.set(x, y, z, y === top ? (hash(x, z, k) < 0.2 ? 0xc89a62 : 0xd2a86e) : 0xb48a5a); }
    put(v, 0.25, p.x, G - 0.05, p.z, yaw, { col: 'none', noShadow: true });
    const SEG = 8;                                                                 // gobba fatta di 6 tratti inclinati che seguono la curva: l'auto prende il volo
    for (let q = 0; q < SEG; q++) { const u0 = q / SEG, u1 = (q + 1) / SEG, h0 = (1 - Math.cos(u0 * Math.PI * 2)) / 2 * H, h1 = (1 - Math.cos(u1 * Math.PI * 2)) / 2 * H, um = (u0 + u1) / 2 - 0.5;
      slopeCol(p.x + p.dx * LEN * um, p.z + p.dz * LEN * um, yaw, LEN / SEG, h0, h1, 9.8); }
  }
  // gomme e balle di fieno sul bordo esterno, bandierine
  for (let s = 4; s < TRACK_LEN; s += 9) {
    const p = trackAt(s), a = trackAt(s + 6), turn = p.dx * a.dz - p.dz * a.dx, side = turn > 0 ? 1 : -1, off = TW + 1.4;
    const x = p.x - p.dz * off * side, z = p.z + p.dx * off * side;
    if (!onLand(x, z) || shoreDist(x, z) < 2) continue;
    if (Math.abs(turn) > 0.02) { put(tires(3), HB, x, G, z, rnd() * 3, { col: [-0.6, 0, -0.6, 0.6, 0.8, 0.6] }); }
    else if (hash(Math.floor(s), 1, 2) < 0.5) put(hayBale(), HB, x, G, z, Math.atan2(p.dx, p.dz), { col: [-0.65, 0, -0.45, 0.65, 0.75, 0.45] });
    if (hash(Math.floor(s), 4, 2) < 0.3) { const fx2 = p.x + p.dz * (TW + 1.2) * side, fz2 = p.z - p.dx * (TW + 1.2) * side; if (onLand(fx2, fz2)) put(flagPole(pick([0xe8302a, 0xf2c230, 0x2f5f9e])), HB, fx2, G, fz2, rnd() * 3, { col: 'none' }); }
  }
  // arco di partenza con la scritta, auto da rally pronte
  { const p = trackAt(0), yaw = Math.atan2(p.dx, p.dz), v = new Vox(), Wv = Math.round((TW * 2 + 2) * 8);
    for (const x of [0, 1, Wv - 2, Wv - 1]) for (let y = 0; y < 40; y++) for (let z = 0; z < 2; z++) v.set(x, y, z, 0x2a2b33);
    for (let x = 0; x < Wv; x++) for (let y = 34; y < 42; y++) for (let z = 0; z < 2; z++) v.set(x, y, z, y === 34 || y === 41 ? 0xf4f4f0 : 0xe8302a);
    put(v, HB, p.x, G, p.z, yaw + Math.PI / 2, { col: 'none' });
    for (const sd of [-1, 1]) colliders.push({ x: +(p.x - p.dz * (TW + 1) * sd).toFixed(3), y: G + 2.5, z: +(p.z + p.dx * (TW + 1) * sd).toFixed(3), sx: 0.3, sy: 5, sz: 0.3, r: 0 });
    label('RALLY', p.x + p.dx * 0.2, G + 4.75, p.z + p.dz * 0.2, Math.atan2(-p.dx, -p.dz) + Math.PI, 1.6);
    label('RALLY', p.x - p.dx * 0.2, G + 4.75, p.z - p.dz * 0.2, Math.atan2(-p.dx, -p.dz), 1.6);
    mark('rally', p.x - p.dx * 6, p.z - p.dz * 6, yaw);
    // tribune vuote lungo il rettilineo e box dei meccanici dall'altra parte
    const standFree = (cx, cz, hw, hd, r) => { const c = Math.cos(r), sn = Math.sin(r);
      for (let a = -hw; a <= hw; a += 1) for (let b = -hd; b <= hd; b += 1) { const x = cx + a * c + b * sn, z = cz - a * sn + b * c; if (!onLand(x, z) || trackInfo(x, z).d < TW + 1.5 || roadInfo(x, z).d < RW + 1 || OCC.has(oc(x, z))) return false; } return true; };
    const placeBeside = (kind, s0, side, fn) => { for (let ds = 0; ds < 120; ds += 3) for (const sg of [1, -1]) { const q = trackAt(s0 + ds * sg), nx = q.dz * side, nz = -q.dx * side, off = TW + (kind === 'stand' ? 5.5 : 6);
        const cx = q.x + nx * off, cz = q.z + nz * off, r = Math.atan2(nx, nz), hw = kind === 'stand' ? 8 : 9, hd = kind === 'stand' ? 3.5 : 3.5;
        if (standFree(cx, cz, hw, hd, r)) { fn(cx, cz, r); occupyRot(cx, cz, hw + 0.5, hd + 0.5, r); return true; } } return false; };
    const stand = () => { const v = new Vox(), Lx = 128, D = 48;                                  // 16 m × 6 m, 5 gradoni, tetto
      for (let x = 0; x < Lx; x++) for (let z = 0; z < D; z++) { const tier = Math.min(4, Math.floor(z / 9)), top = 4 + tier * 4;
        for (let y = 0; y < top; y++) v.set(x, y, z, 0xb5b0a8);
        if (z % 9 > 2 && z % 9 < 7 && x % 4 !== 0 && x > 2 && x < Lx - 3) { const sc = [0xd8302a, 0x2f6fd6, 0xf4f4f0, 0xf2c230, 0x2aa89a][tier]; v.set(x, top, z, sc); v.set(x, top + 1, z, z % 9 > 4 ? sc : 0); } }
      for (let x = 0; x < Lx; x++) for (let y = 0; y < 34; y++) v.set(x, y, D, 0x8a867e);                                 // muro dietro
      for (const x of [0, Lx - 1]) for (let z = 0; z < D; z++) for (let y = 0; y < 26; y++) v.set(x, y, z, 0x9a968e);
      for (const x of [2, 42, 84, Lx - 3]) for (let y = 0; y < 40; y++) v.set(x, y, D - 2, 0x5a5e68);                      // pali del tetto
      for (let x = -2; x < Lx + 2; x++) for (let z = 10; z < D + 2; z++) v.set(x, 40, z, (x >> 3) % 2 ? 0xe8302a : 0xf4f4f0);
      return v; };
    const pits = () => { const v = new Vox(), Lx = 144, D = 48, H = 30;                          // 4 box con saracinesche
      for (let x = 0; x < Lx; x++) for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) { const front = z === 0, door = front && x % 36 > 4 && x % 36 < 32 && y < 24;
        if (front || z === D - 1 || x === 0 || x === Lx - 1 || x % 36 === 0 || y === H - 1) v.set(x, y, z, door ? (y % 3 === 0 ? 0x7a7f88 : 0x9aa0aa) : y > H - 4 ? 0xe8302a : 0xf0ece4); }
      for (let x = -2; x < Lx + 2; x++) for (let z = -6; z < D + 1; z++) v.set(x, H, z, 0x3a3d48);
      for (let x = 0; x < Lx; x++) for (let z = -24; z < 0; z++) v.set(x, 0, z, (x >> 3) % 2 && z > -4 ? 0xf2c230 : 0x6a6e78);     // piazzola d'asfalto
      return v; };
    placeBeside('stand', -20, 1, (x, z, r) => { put(stand(), HB, x, G, z, r, { col: [-8, 0, -3, 8, 3, 3] }); label('TRIBUNA', x - Math.sin(r) * 3.2, G + 3.6, z - Math.cos(r) * 3.2, r + Math.PI, 0.9, '#ffffff'); });
    placeBeside('stand', 60, 1, (x, z, r) => put(stand(), HB, x, G, z, r, { col: [-8, 0, -3, 8, 3, 3] }));
    placeBeside('pits', 25, -1, (x, z, r) => { put(pits(), HB, x, G, z, r, { col: [-9, 0, -3, 9, 3.75, 3] }); for (let k = 0; k < 4; k++) label('BOX ' + (k + 1), x - Math.sin(r) * 3.1 + Math.cos(r) * (k - 1.5) * 4.5, G + 3.4, z - Math.cos(r) * 3.1 - Math.sin(r) * (k - 1.5) * 4.5, r + Math.PI, 0.6, '#ffffff'); });
    for (const [k, kind] of [[0, 'sport_red'], [1, 'suv_black'], [2, 'sport_red']]) { const b = trackAt(-8 - k * 6); parking.push({ x: +(b.x + b.dz * 2 * (k % 2 ? 1 : -1)).toFixed(2), z: +(b.z - b.dx * 2 * (k % 2 ? 1 : -1)).toFixed(2), rot: +Math.atan2(b.dx, b.dz).toFixed(4), kind, force: true }); }
  }
}

/* ============================== CANCELLO DELLA PISTA (sbarra, la muove Godot) ============================== */
if (roadBy('C9')) { const r = roadBy('C9'), p = at(r, r.len * 0.55), yaw = Math.atan2(p.dx, p.dz), nx = p.dz, nz = -p.dx;
  mark('rally_gate', p.x, p.z, yaw);
  const booth = new Vox(); for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < 22; y++) { const w = x === 0 || x === 15 || z === 0 || z === 15; if (w || y === 21) booth.set(x, y, z, y > 9 && y < 17 && w && (x % 15 !== 0 || z % 15 !== 0) ? GLASS : y > 18 ? 0xe8302a : 0xf0ece4); }
  put(booth, HB, p.x + nx * (RW + 1.6), G, p.z + nz * (RW + 1.6), yaw, { col: [-1, 0, -1, 1, 2.75, 1] });
  label('PISTA RALLY', p.x - nx * (RW + 1.2), G + 2.6, p.z - nz * (RW + 1.2), yaw + Math.PI, 0.8, '#ffe14a');
}

/* ============================== DOSSI SULLE STRADE ============================== */
for (const road of []) {                                                          // dossi tolti (richiesta)
  if (road.bridge || road.ring || road.elev || road.len < 40) continue;
  for (let s = 18; s < road.len - 14; s += 34) {
    const p = at(road, s);
    if (isJunction(p.x, p.z, RW + 9) || railDist(p.x, p.z) < 9 || crossings.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 14) || !onLand(p.x, p.z)) continue;
    const yaw = Math.atan2(p.dx, p.dz);
    put(bumpModel(RW * 2), HB, p.x, G, p.z, yaw, { col: 'none', noShadow: true });
    colliders.push({ x: +p.x.toFixed(3), y: +(G - 0.05 + (HAS_T ? TY(p.x, p.z) : 0)).toFixed(3), z: +p.z.toFixed(3), sx: RW * 2, sy: 0.4, sz: 0.55, r: +yaw.toFixed(4) });
    bumps.push({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: +yaw.toFixed(4) });
  }
}

/* ============================== LAMPIONI, PALI DELLA LUCE, FILARI DI ALBERI ============================== */
const roadSafe = (x, z, m = 0.3) => roadInfo(x, z).d >= RW + m && railDist(x, z) > 3.2 && trackInfo(x, z).d > TW + 0.5;   // mai sulla carreggiata (anche di altre strade)
for (const road of ROADS) {
  if (road.bridge || road.ring || road.elev) continue;
  let line = [];
  for (let s = 6; s < road.len - 4; s += 19) {
    const p = at(road, s), x = p.x - p.dz * (RW + 0.45), z = p.z + p.dx * (RW + 0.45);
    if (onLand(x, z) && !isJunction(x, z, RW + 3) && roadSafe(x, z, 0.35) && !padAt(x, z)) line.push([+x.toFixed(2), +z.toFixed(2)]); else if (line.length) { if (line.length > 1) poles.push(line); line = []; }
  }
  if (line.length > 1) poles.push(line);
  for (let s = 14; s < road.len - 6; s += 24) {
    const p = at(road, s), x = p.x + p.dz * (RW + 0.5), z = p.z - p.dx * (RW + 0.5);
    if (!onLand(x, z) || isJunction(x, z, RW + 3) || !roadSafe(x, z, 0.35)) continue;
    put(MD.lampPost(), 1 / 16, x, G, z, Math.atan2(-p.dx, -p.dz), { col: [-0.15, 0, -0.15, 0.15, 4, 0.15] });
  }
}
let trees = 0;
const plant = (x, z, kind, seed) => {
  const v = kind === 'palm' ? MD.palm({ h: 90 + (seed % 4) * 12, seed }) : kind === 'bush' ? MD.bush({ r: 8 + (seed % 5), seed, berry: [0xe03a3a, 0xf08ac0, null][seed % 3] }) : MD.bigTree({ kind, r: 20 + (seed % 4) * 3, h: 28 + (seed % 5) * 3, seed });
  if (kind === 'palm') put(downsample(v, 2), HB, x, G, z, 0, { col: 'none' }); else put(downsample(v, 4), HB * 2, x, G, z, 0, { col: 'none' });
  if (kind !== 'bush') colliders.push({ x: +x.toFixed(2), y: +(G + 1.5 + (HAS_T ? TY(x, z) : 0)).toFixed(3), z: +z.toFixed(2), sx: 0.5, sy: 3, sz: 0.5, r: 0 });
  trees++;
};
if (LAY) for (const p of LAY.places || []) {                                         // alberi, bagnini e auto parcheggiate messi a mano
  if (['palm', 'green', 'red', 'pink', 'bush'].includes(p.kind)) { if (onLand(p.x, p.z) && roadInfo(p.x, p.z).d > RW + 0.5) { plant(p.x, p.z, p.kind, Math.floor(rnd() * 50)); occupy(p.x - 0.8, p.z - 0.8, p.x + 0.8, p.z + 0.8); } }
  else if (p.kind === 'lifeguard') { put(lifeguard(), HB, p.x, G, p.z, 0, { col: [-1, 0, -1, 1, 4, 1] }); occupy(p.x - 1.5, p.z - 1.5, p.x + 1.5, p.z + 1.5); }
  else if (p.kind === 'car') {                                                     // auto parcheggiata: se il posto è occupato (casa, recinto) cerca lì vicino
    const r = p.rot || 0; let spot = null;
    for (const d of [0, 1.5, 3, 4.5, 6, 8]) { for (let k = 0; k < (d ? 8 : 1); k++) { const x = p.x + Math.cos(k * Math.PI / 4) * d, z = p.z + Math.sin(k * Math.PI / 4) * d; if (footFree(x, z, 1.1, 2.4, r, 0, RW + 0.8)) { spot = [x, z]; break; } } if (spot) break; }
    if (!spot && roadInfo(p.x, p.z).d > RW + 0.8) spot = [p.x, p.z];
    if (spot) { occupyRot(spot[0], spot[1], 1.3, 2.6, r); parking.push({ x: +spot[0].toFixed(2), z: +spot[1].toFixed(2), rot: +r.toFixed(4), kind: p.car || 'sedan_red', force: true }); } }
}
for (const road of AUTO.trees ? ROADS : []) {
  if (road.bridge || road.elev) continue;
  for (const side of [-1, 1]) for (let s = 5; s < road.len - 5; s += road.shops || road.city ? 10 : 13) {
    const p = at(road, s), off = road.ring ? RR - 4 : RW + SW + 1.3, x = p.x - p.dz * off * side, z = p.z + p.dx * off * side;
    if (road.ring) continue;
    if (!onLand(x, z) || shoreDist(x, z) < 3 || isJunction(x, z, RW + 4) || !roadSafe(x, z, SW + 0.8) || !isFree(x - 0.8, z - 0.8, x + 0.8, z + 0.8) || padAt(x, z)) continue;
    const kind = road.city ? (rnd() < 0.7 ? 'palm' : 'green') : road.shops ? (rnd() < 0.7 ? 'red' : 'green') : (rnd() < 0.65 ? 'palm' : pick(['green', 'bush', 'red']));
    plant(x, z, kind, Math.floor(rnd() * 50)); occupy(x - 0.8, z - 0.8, x + 0.8, z + 0.8);
  }
}
if (!LAY) { plant(RO[0], RO[1], 'palm', 7); plant(RO[0] + 2.5, RO[1] + 1.5, 'bush', 3); plant(RO[0] - 2.2, RO[1] - 1.8, 'bush', 9); }   // aiuola della rotonda
for (let k = 0; k < 14000 && trees < (LAY ? (AUTO.trees ? (LAY.auto?.treeCount ?? 300) : 0) : 470); k++) {
  const x = X0 + 8 + rnd() * (X1 - X0 - 16), z = Z0 + rnd() * (Z1 - Z0);
  if (!onLand(x, z) || shoreDist(x, z) < 3 || isBeachSide(x, z) || !roadSafe(x, z, SW + 1) || padAt(x, z)) continue;
  const kind = (LAY ? trackInfo(x, z).d < 30 : x < -262) ? pick(['palm', 'bush', 'bush', 'green']) : ['palm', 'palm', 'green', 'palm', 'red', 'green', 'bush', 'bush', 'pink'][Math.floor(rnd() * 9)];
  const rad = kind === 'bush' ? 1 : kind === 'palm' ? 1.2 : 2.3;
  if (!isFree(x - rad, z - rad, x + rad, z + rad)) continue;
  plant(x, z, kind, k % 50); occupy(x - rad * 0.6, z - rad * 0.6, x + rad * 0.6, z + rad * 0.6);
}
for (const road of ROADS) { if (road.bridge || road.ring || road.elev) continue; for (let s = 11; s < road.len - 8; s += 27) { const p = at(road, s), x = p.x + p.dz * (RW + 1.1), z = p.z - p.dx * (RW + 1.1); if (onLand(x, z) && !isJunction(x, z, RW + 3) && roadSafe(x, z, 0.8)) props.push({ kind: pick(['bin', 'cone', 'box', 'bin']), x: +x.toFixed(2), z: +z.toFixed(2), rot: 0 }); } }

/* ============================== SPIAGGE, PONTILI, BARCHE ============================== */
for (let k = 0; k < (AUTO.beach ? (LAY ? 3000 : 420) : 0); k++) {
  const x = LAY ? X0 + rnd() * (X1 - X0) : -70 + rnd() * 520, z = LAY ? Z0 + rnd() * (Z1 - Z0) : -130 + rnd() * 200;
  if (!isBeachSide(x, z) || shoreDist(x, z) < 3 || OCC.has(oc(x, z)) || roadInfo(x, z).d < RW + SW + 1) continue;
  put(umbrella([0xe8302a, 0x2a8ad8, 0xf2c230, 0x22c6a6][k % 4]), HB, x, G, z, 0, { col: 'none' }); occupy(x - 1, z - 1, x + 1, z + 1);
  const tv = new Vox(); for (let a = 0; a < 6; a++) for (let b = 0; b < 14; b++) tv.set(a, 0, b, (b >> 1) % 2 ? 0xffffff : [0xf6c4cf, 0x56d0c6, 0xf2c230][k % 3]); put(tv, HB, x + 1.4, G, z + 0.3, rnd() * 3, { col: 'none', noShadow: true });
}
for (const [x, z] of LAY ? [] : [[-10, 56], [30, 54], ...[[0, 40], [80, 44]].map(bToWorld)]) if (onLand(x, z)) { put(lifeguard(), HB, x, G, z, 0, { col: [-1, 0, -1, 1, 4, 1] }); occupy(x - 1.5, z - 1.5, x + 1.5, z + 1.5); }
let boats = 0;
const seaplaneAt = {};                                                             // due idrovolanti per isola, ormeggiati ai primi due pontili lunghi
for (const [pi, p] of ISLANDS.entries()) for (let i = 0; i < p.length; i += 7) {
  const a = p[i], b = p[(i + 1) % p.length], nx = b[1] - a[1], nz = -(b[0] - a[0]), l = Math.hypot(nx, nz); if (l < 0.01) continue;
  let ox = nx / l, oz = nz / l; if (onLand(a[0] + ox * 3, a[1] + oz * 3)) { ox = -ox; oz = -oz; }
  if (isBeachSide(a[0] - ox * 3, a[1] - oz * 3) || roadInfo(a[0], a[1]).d < 14 || railDist(a[0], a[1]) < 14 || trackInfo(a[0], a[1]).d < 12) continue;
  const len = 10 + Math.floor(hash(i, 3, 1) * 12), r = Math.atan2(ox, oz);
  if (!onLand(a[0] - ox * 1.5, a[1] - oz * 1.5) || OCC.has(oc(a[0] - ox * 2, a[1] - oz * 2))) continue;
  put(pier(len + 2), HB * 2, a[0] + ox * (len / 2 - 1), G - 0.3, a[1] + oz * (len / 2 - 1), r, { col: 'none', keepY: true });   // parte un metro dentro la riva: si sale a piedi
  colliders.push({ x: +(a[0] + ox * (len / 2 - 1)).toFixed(3), y: G - 0.3, z: +(a[1] + oz * (len / 2 - 1)).toFixed(3), sx: 4, sy: 0.5, sz: len + 2, r: +r.toFixed(4) });
  const key = 'ABCDEFGHIJ'[pi]; let planeSide = 0;
  if ((seaplaneAt[key] || 0) < 2 && len >= 13) { const t = len - 5, px = a[0] + ox * t + oz * 6.5, pz = a[1] + oz * t - ox * 6.5;
    if (!onLand(px, pz) && shoreDist(px, pz) > 4) { planeSide = 1; const k2 = key + (seaplaneAt[key] ? '2' : ''); seaplaneAt[key] = (seaplaneAt[key] || 0) + 1; mark('seaplane_' + k2, px, pz, r);
      mark('seaplane_dock_' + k2, a[0] + ox * t + oz * 1.2, a[1] + oz * t - ox * 1.2, r); label('IDROVOLANTE', a[0] + ox * 2 + oz * 2.4, G + 1.6, a[1] + oz * 2 - ox * 2.4, r + Math.PI / 2, 0.8, '#ffe14a'); } }
  for (const sd of [-1, 1]) if (sd !== planeSide && hash(i, sd + 5, 2) < 0.75) {
    const t = 4 + hash(i, sd, 7) * (len - 7), bx = a[0] + ox * t + oz * 2.6 * sd, bz = a[1] + oz * t - ox * 2.6 * sd;
    if (!onLand(bx, bz) && shoreDist(bx, bz) > 1.5) { put(boat(pick([0x2f5f9e, 0xc8463a, 0x22a68a, 0xf2c230]), boats), HB, bx, WATER_Y - 0.15, bz, r + (hash(i, sd, 9) - 0.5) * 0.3, { col: 'none', keepY: true }); boats++; }
  }
}
for (let k = 0; k < (AUTO.boats ? 24 : 0); k++) {
  const x = X0 + rnd() * (X1 - X0), z = Z0 + rnd() * (Z1 - Z0); if (onLand(x, z) || shoreDist(x, z) < 6 || shoreDist(x, z) > 30) continue;
  put(boat(pick([0x2f5f9e, 0xc8463a, 0x22a68a]), k), HB, x, WATER_Y - 0.15, z, rnd() * 6.28, { col: 'none', keepY: true }); boats++;
}

/* ============================== TERRENO ============================== */
if (!process.env.FAST) buildGround();

/* ============================== PERCORSI PEDONALI ============================== */
const walk = [];
for (const road of ROADS) {
  if (road.bridge || road.ring || road.elev) continue;
  const go = [], back = [];
  for (let s = 2; s < road.len - 2; s += 5) { const p = at(road, s); go.push([+(p.x - p.dz * (RW + 0.9)).toFixed(2), +(p.z + p.dx * (RW + 0.9)).toFixed(2)]); back.unshift([+(p.x + p.dz * (RW + 0.9)).toFixed(2), +(p.z - p.dx * (RW + 0.9)).toFixed(2)]); }
  if (go.length > 2) walk.push([...go, ...back]);
}

/* ============================== CONTROLLO: ogni cosa al suo posto ============================== */
{ let bad = 0;
  for (const line of poles) for (const [x, z] of line) if (roadInfo(x, z).d < RW + 0.3) bad++;
  for (const p of props) if (roadInfo(p.x, p.z).d < RW + 0.3) bad++;
  for (const c of colliders) if (c.h !== undefined && roadInfo(c.x, c.z).d < RW + Math.min(c.sx, c.sz) / 2 - 0.5) bad++;
  for (const p of parking) if (!p.lot && !p.force && roadInfo(p.x, p.z).d < RW) bad++;
  console.log(bad ? `ATTENZIONE: ${bad} oggetti sulla carreggiata` : 'controllo posizioni: tutto a posto'); }

/* ============================== ESPORTAZIONE ============================== */
function terrainExport() {                                                        // rilievi per la collisione (HeightMapShape3D in Godot), un valore per metro in cm
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
  for (let j = 0; j < FH_; j++) for (let i = 0; i < FW_; i++) if (FG[i + j * FW_] > 0.02) { const x = X0 + i / 2, z = Z0 + j / 2; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); }
  for (const p of pads) if (p.y > 0.02) { a = Math.min(a, p.cx - p.rad); b = Math.max(b, p.cx + p.rad); c = Math.min(c, p.cz - p.rad); d = Math.max(d, p.cz + p.rad); }
  if (a > b) return null;
  const x0 = Math.floor(a) - 2, z0 = Math.floor(c) - 2, w = Math.ceil(b) + 3 - x0, h = Math.ceil(d) + 3 - z0, out = [];
  for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) { const pd = padAt(x, z); out.push(onLand(x, z) ? Math.round((G + (pd ? pd[0].y : TY(x, z))) * 100) : Math.round((G - 1) * 100)); }
  return { x0, z0, w, h, d: out };
}
const CH = 32, chunks = new Map();
for (const inst of instances) {
  const { m, ox, oy, oz, x, y, z, r, ns } = inst, c = Math.cos(r), s = Math.sin(r), nf = m.glow.length;
  const big = m.max[0] - m.min[0] > CH || m.max[2] - m.min[2] > CH;
  for (let f = 0; f < nf; f++) {
    let cxs = 0, czs = 0; const wp = [];
    for (let k = 0; k < 4; k++) { const i = (f * 4 + k) * 3, lx = m.pos[i] + ox, ly = m.pos[i + 1] + oy, lz = m.pos[i + 2] + oz, wx = x + lx * c + lz * s, wz = z - lx * s + lz * c; wp.push(wx, y + ly, wz); cxs += wx; czs += wz; }
    const kx = Math.floor((big ? cxs / 4 : x) / CH), kz = Math.floor((big ? czs / 4 : z) / CH);
    const key = (ns ? 'ground_' : 'chunk_') + kx + '_' + kz;
    if (!chunks.has(key)) chunks.set(key, { pos: [], col: [], glow: [] });
    const ch = chunks.get(key); for (const q of wp) ch.pos.push(+q.toFixed(4)); for (let k = 0; k < 16; k++) ch.col.push(m.col[f * 16 + k]); ch.glow.push(m.glow[f]);
  }
}
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.glb')) fs.unlinkSync(path.join(OUT, f));
let faces = 0; const chunkList = [];
for (const [key, ch] of chunks) { const [ix, iz] = key.split('_').slice(-2).map(Number), cx0 = ix * CH + CH / 2, cz0 = iz * CH + CH / 2;
  for (let i = 0; i < ch.pos.length; i += 3) { ch.pos[i] = +(ch.pos[i] - cx0).toFixed(4); ch.pos[i + 2] = +(ch.pos[i + 2] - cz0).toFixed(4); }
  const r = writeGLB(path.join(OUT, key + '.glb'), [{ name: key, ...ch, translation: [cx0, 0, cz0] }]); faces += r.faces; chunkList.push(key); }
const old = JSON.parse(fs.readFileSync(path.join(ROOT, 'city', 'city.json'), 'utf8'));
fs.writeFileSync(path.join(OUT, 'city.json'), JSON.stringify({
  chunks: chunkList, colliders, ...(HAS_T ? { terrain: terrainExport() } : {}), lights: [], signs: [], markers, doors, props, parking, labels, poles, walk_loops: walk, crossings, bumps, signals,
  road_graph: { nodes: nodes.map(([x, z], i) => [x, HAS_T ? +(G + NODE_Y[i]).toFixed(3) : G, z]), edges }, rail: railPts.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]), rail_loop: HAS_RAIL, ...(LAY ? { rails: LINES.map(L => L.railPts.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)])) } : {}), surface: { x0: X0, z0: Z0, w: SURF_W, h: SURF_H, rle: surfRLE() },
  track: TRACK.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]),
  elevated: (() => { const r = roadBy('EL'), out = []; if (!r) return out; for (let s = 0; s <= r.len + 0.01; s += 0.5) { const q = at(r, s); out.push([+q.x.toFixed(2), +(G + elevAt(r, s)).toFixed(3), +q.z.toFixed(2)]); } return out; })(),
  islands: ISLANDS.map(p => p.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)])), roads: { x: [], z: [], halfWidth: RW, ground: G }, cars: old.cars,
}));
console.log(`isole: ${houses} case, ${shops} negozi, ${towers} palazzi, ${trees} alberi, ${boats} barche, ${bumps.length} dossi, ${signals.length} semafori, ${nodes.length} incroci, ${edges.length} tratti, ${crossings.length} passaggi a livello, ${chunkList.length} blocchi, ${faces} facce, ${colliders.length} collisioni, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (process.env.MAP) { const [x0, x1, z0, z1] = process.env.MAP.split(',').map(Number); for (let z = z0; z < z1; z += 2) { let l = ''; for (let x = x0; x < x1; x += 1.5) l += !onLand(x, z) ? (railDist(x, z) < 1.5 ? '+' : '~') : roadInfo(x, z).d < RW ? '=' : railDist(x, z) < 1.5 ? '+' : trackInfo(x, z).d < TW ? 'o' : padAt(x, z) ? 'p' : OCC.has(oc(x, z)) ? '#' : isBeachSide(x, z) ? ':' : '.'; console.log(l); } }
