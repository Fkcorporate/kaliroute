/* Contrôle d'identité maison, vu du serveur : démarre le processus de calcul à la demande, l'arrête au repos. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { fork } = require('child_process');
const room = () => { let m = os.totalmem(); for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) try { const x = +fs.readFileSync(f, 'utf8'); if (x > 0) m = Math.min(m, x); } catch (e) { } return m; };
module.exports = ({ worker = path.join(__dirname, 'travail.js') } = {}) => {
  const files = ['modeles/repere.ort', 'modeles/vrai27.ort', 'modeles/vrai40.ort', 'modeles/mrz.traineddata', 'modeles/visage.ort.0', 'modeles/visage.ort.1', 'modeles/visage.ort.2', 'modeles/visage.ort.3', 'modeles/visage.ort.4', 'modeles/visage.ort.5', 'moteur/ort.js', 'moteur/lecture.js', 'moteur/ort-wasm-simd-threaded.mjs', 'moteur/jpeg/decoder.js', 'moteur/ort-wasm-simd-threaded.wasm.0', 'moteur/ort-wasm-simd-threaded.wasm.1', 'moteur/ort-wasm-simd-threaded.wasm.2'].every(f => fs.existsSync(path.join(__dirname, f))), big = room() >= 9e8, W = new Map(); let p = null, n = 0, idle;
  const stop = why => { const q = p; p = null; if (q) { q.removeAllListeners(); q.kill(); } for (const w of W.values()) { clearTimeout(w.t); w.no(new Error(why || 'arrêt')); } W.clear(); };
  const up = () => { if (p) return p; p = fork(worker, [], { serialization: 'advanced', env: { PATH: process.env.PATH }, execArgv: ['--max-old-space-size=160'] }); p.on('message', m => { const w = W.get(m.id); if (w) { W.delete(m.id); clearTimeout(w.t); w.ok(m.r); } }); p.on('exit', () => stop('processus arrêté')); p.on('error', () => stop('processus en erreur')); return p; };
  const ask = m => new Promise((ok, no) => { if (W.size > 24) return no(new Error('occupé')); clearTimeout(idle); idle = setTimeout(() => stop(), 1.8e5); idle.unref(); const id = ++n, t = setTimeout(() => stop('trop long'), 45000); W.set(id, { ok, no, t }); up().send({ id, ...m }, e => { if (e) stop('envoi impossible'); }); });
  process.on('exit', () => p && p.kill()); return { ready: files && big, files, big, ask, stop };
};
