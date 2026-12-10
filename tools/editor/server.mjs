// Editor delle mappe: piccolo server locale (solo questo computer) che mostra l'editor nel browser,
// salva le mappe in tools/maps/<nome>.json, le costruisce col generatore e avvia il gioco.
// Uso: node tools/editor/server.mjs   (oppure editor-mappe.bat)  →  http://localhost:8765
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const MAPS = path.join(ROOT, 'tools', 'maps');
const GODOT_DIR = path.join(ROOT, 'godot');
const PORT = 8765;
fs.mkdirSync(MAPS, { recursive: true });

const godotExe = console_ => {
  const base = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages', 'GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe');
  return path.join(base, console_ ? 'Godot_v4.7.2-stable_win64_console.exe' : 'Godot_v4.7.2-stable_win64.exe');
};
const okName = n => typeof n === 'string' && /^[a-z0-9_-]{1,40}$/.test(n);
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const readBody = req => new Promise((ok, ko) => { let s = ''; req.on('data', d => { s += d; if (s.length > 20e6) ko(new Error('troppo grande')); }); req.on('end', () => ok(s)); req.on('error', ko); });

// esegue un programma e manda il suo output riga per riga al browser
function run(res, cmd, args, env, cwd) {
  return new Promise(resolve => {
    res.write(`> ${path.basename(cmd)} ${args.join(' ')}\n`);
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env } });
    p.stdout.on('data', d => res.write(d)); p.stderr.on('data', d => res.write(d));
    p.on('error', e => { res.write('ERRORE: ' + e.message + '\n'); resolve(1); });
    p.on('close', code => resolve(code));
  });
}

let building = false;
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const name = u.searchParams.get('name');
    if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) return send(res, 200, fs.readFileSync(path.join(HERE, 'editor.html'), 'utf8'), 'text/html');
    if (req.method === 'GET' && u.pathname === '/api/maps') return send(res, 200, fs.readdirSync(MAPS).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort());
    if (req.method === 'GET' && u.pathname === '/api/map') {
      if (!okName(name)) return send(res, 400, { error: 'nome non valido' });
      const f = path.join(MAPS, name + '.json');
      return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f, 'utf8')) : send(res, 404, { error: 'mappa non trovata' });
    }
    if (req.method === 'GET' && u.pathname === '/api/reference') {   // le isole attuali del gioco come mappa modificabile (punti di controllo veri)
      const tmp = path.join(os.tmpdir(), 'minicity_layout.json');
      const code = await new Promise(ok => { const p = spawn(process.execPath, [path.join(ROOT, 'tools', 'vox', 'island.mjs')], { cwd: ROOT, env: { ...process.env, EXPORT_LAYOUT: tmp } }); p.on('close', ok); p.on('error', () => ok(1)); });
      if (code !== 0) return send(res, 500, { error: 'esportazione non riuscita' });
      const lay = JSON.parse(fs.readFileSync(tmp, 'utf8'));
      const c = JSON.parse(fs.readFileSync(path.join(GODOT_DIR, 'assets', 'island', 'city.json'), 'utf8'));
      const r1 = v => Math.round(v * 10) / 10, places = [];
      const MK = { hospital_door: 'OSPEDALE', police_door: 'POLIZIA', bar_door: 'BAR', armory: 'ARMERIA', hotel_door: 'MOTEL', fruit_shop: 'FRUTTA' };
      for (const [k, kind] of Object.entries(MK)) if (c.markers[k]) places.push({ kind, x: r1(c.markers[k].x), z: r1(c.markers[k].z) });
      for (const l of c.labels) if (['BANCA', 'FARMACIA', 'BARBIERE'].includes(l.text) && l.x > -128) places.push({ kind: l.text, name: l.text, x: r1(l.x), z: r1(l.z) });
      if (c.markers.station_A) places.push({ kind: 'station', x: r1(c.markers.station_A.x), z: r1(c.markers.station_A.z) });
      return send(res, 200, { ...lay, places, auto: { buildings: true, trees: true, treeCount: 470, beach: true, boats: true } });
    }
    if (req.method === 'POST' && u.pathname === '/api/save') {
      if (!okName(name)) return send(res, 400, { error: 'nome non valido: solo lettere minuscole, numeri, - e _' });
      const data = JSON.parse(await readBody(req)); data.name = name;
      fs.writeFileSync(path.join(MAPS, name + '.json'), JSON.stringify(data, null, 1));
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && u.pathname === '/api/build') {
      if (!okName(name) || !fs.existsSync(path.join(MAPS, name + '.json'))) return send(res, 400, 'salva prima la mappa\n', 'text/plain');
      if (building) return send(res, 409, 'sto già costruendo una mappa, aspetta\n', 'text/plain');
      building = true;
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      try {
        res.write('Costruisco la mappa "' + name + '" (1-3 minuti)...\n');
        const t0 = Date.now();
        let code = await run(res, process.execPath, ['--max-old-space-size=8000', path.join(ROOT, 'tools', 'vox', 'island.mjs')], { MAPFILE: path.join(MAPS, name + '.json') }, ROOT);
        if (code === 0) { res.write('\nImporto i modelli in Godot...\n'); code = await run(res, godotExe(true), ['--headless', '--path', GODOT_DIR, '--import'], {}, GODOT_DIR); }
        res.write(code === 0 ? `\nFATTO in ${Math.round((Date.now() - t0) / 1000)} s: premi "Gioca".\n` : '\nERRORE (codice ' + code + ')\n');
      } finally { building = false; res.end(); }
      return;
    }
    if (req.method === 'POST' && u.pathname === '/api/play') {
      if (!okName(name) || !fs.existsSync(path.join(GODOT_DIR, 'assets', 'maps', name, 'city.json'))) return send(res, 400, { error: 'costruisci prima la mappa' });
      const p = spawn(godotExe(false), ['--path', GODOT_DIR, 'res://scenes/retro.tscn', '--', '--map=' + name], { detached: true, stdio: 'ignore' }); p.unref();
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'non trovato' });
  } catch (e) { try { send(res, 500, { error: String(e.message || e) }); } catch { } }
});
server.listen(PORT, '127.0.0.1', () => console.log(`Editor delle mappe: http://localhost:${PORT}  (chiudi questa finestra per fermarlo)`));
