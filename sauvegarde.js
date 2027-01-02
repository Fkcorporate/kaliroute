/* Copie automatique, chaque nuit, chez un second hébergeur compatible S3 (Cloudflare R2, Backblaze, Scaleway…).
   L'archive contient tout le dossier de données et la clé SECRET_KEY. Elle est compressée puis chiffrée avec BACKUP_PASS : l'hébergeur ne peut rien lire.
   Sept copies de la semaine et quatre du dimanche : rien ne reste plus de cinq semaines. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), zlib = require('zlib'), http = require('http'), https = require('https'), { once } = require('events'), { pipeline } = require('stream/promises'), { Transform } = require('stream');
const MAGIC = Buffer.from('KALI1'), key = (pass, salt) => crypto.scryptSync(pass, salt, 32, { N: 32768, r: 8, maxmem: 128 * 1024 * 1024 }), VARS = ['BACKUP_URL', 'BACKUP_KEY_ID', 'BACKUP_SECRET', 'BACKUP_PASS'];

/* Signature AWS version 4, seule façon de s'identifier auprès de ces hébergeurs. */
function sign({ method, url, hash, id, secret, region, when }) {
  const h = (k, v) => crypto.createHmac('sha256', k).update(v).digest(), sha = v => crypto.createHash('sha256').update(v).digest('hex'), u = new URL(url), d = when.toISOString().replace(/[-:]|\.\d{3}/g, ''), day = d.slice(0, 8), scope = `${day}/${region}/s3/aws4_request`, names = 'host;x-amz-content-sha256;x-amz-date';
  const canon = [method, u.pathname, '', `host:${u.host}`, `x-amz-content-sha256:${hash}`, `x-amz-date:${d}`, '', names, hash].join('\n'), k = ['s3', 'aws4_request'].reduce(h, h(h('AWS4' + secret, day), region));
  return { 'x-amz-date': d, 'x-amz-content-sha256': hash, Authorization: `AWS4-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=${names}, Signature=${crypto.createHmac('sha256', k).update(['AWS4-HMAC-SHA256', d, scope, sha(canon)].join('\n')).digest('hex')}` };
}
const walk = (root, rel = '') => fs.readdirSync(path.join(root, rel), { withFileTypes: true }).flatMap(e => { const r = rel ? rel + '/' + e.name : e.name; return e.isDirectory() ? walk(root, r) : e.isFile() && !/\.tmp$|^copie\.json$|(^|\/)sauvegarde-[\d-]+\.json$/.test(r) ? [r] : []; });

async function pack(root, out, pass, extra) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(pass, salt), iv);
  async function* all() {
    for (const [n, v] of Object.entries(extra)) { const b = Buffer.from(v); yield Buffer.from(JSON.stringify({ n, s: b.length, x: 1 }) + '\n'); yield b; }
    for (const n of walk(root)) {                                              // un fichier déjà ouvert garde son contenu, même remplacé entre-temps
      let f; try { f = await fs.promises.open(path.join(root, n)); } catch (e) { continue; }
      try { const s = (await f.stat()).size; yield Buffer.from(JSON.stringify({ n, s }) + '\n'); let left = s; while (left) { const b = Buffer.allocUnsafe(Math.min(left, 262144)), { bytesRead } = await f.read(b, 0, b.length, s - left); if (!bytesRead) throw new Error('un fichier a changé pendant la copie'); left -= bytesRead; yield b.subarray(0, bytesRead); } } finally { await f.close(); }
    }
  }
  const sum = crypto.createHash('sha256'), w = fs.createWriteStream(out, { mode: 0o600 }), put = async b => { sum.update(b); if (!w.write(b)) await once(w, 'drain'); }; await put(Buffer.concat([MAGIC, salt, iv]));
  const tap = new Transform({ transform(b, _, ok) { put(b).then(() => ok(), ok); } }); tap.resume(); await pipeline(all, zlib.createGzip({ level: 6 }), c, tap); await put(c.getAuthTag()); w.end(); await once(w, 'finish'); return { hash: sum.digest('hex'), size: fs.statSync(out).size };
}

/* Ouvre une archive dans un dossier neuf. Rien n'est gardé si la phrase est fausse ou si le fichier est abîmé. */
async function unpack(file, dir, pass) {
  const size = fs.statSync(file).size, f = fs.openSync(file, 'r'), head = Buffer.alloc(33), tag = Buffer.alloc(16); if (size < 60) throw new Error('Ce fichier n’est pas une copie Kaliroute.'); fs.readSync(f, head, 0, 33, 0); fs.readSync(f, tag, 0, 16, size - 16); fs.closeSync(f); if (!head.subarray(0, 5).equals(MAGIC)) throw new Error('Ce fichier n’est pas une copie Kaliroute.');
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error('Choisissez un dossier vide.'); const tmp = dir.replace(/[\\/]+$/, '') + '.en-cours'; fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  const d = crypto.createDecipheriv('aes-256-gcm', key(pass, head.subarray(5, 21)), head.subarray(21, 33)); d.setAuthTag(tag); let buf = Buffer.alloc(0), left = 0, out = null, n = 0; const extra = {};
  const close = () => { if (out && out.fd) fs.closeSync(out.fd); else if (out) extra[out.n] = Buffer.concat(out.b).toString(); out = null; };
  const eat = new Transform({ transform(b, _, ok) { try { buf = buf.length ? Buffer.concat([buf, b]) : b; for (;;) { if (out) { const x = buf.subarray(0, left); if (out.fd) fs.writeSync(out.fd, x); else out.b.push(Buffer.from(x)); left -= x.length; buf = buf.subarray(x.length); if (left) break; close(); } const i = buf.indexOf(10); if (i < 0) { if (buf.length > 4096) throw new Error('illisible'); break; } const e = JSON.parse(buf.subarray(0, i)); buf = buf.subarray(i + 1); left = e.s; if (e.x) out = { n: e.n, b: [] }; else { const to = path.resolve(tmp, e.n); if (!to.startsWith(path.resolve(tmp) + path.sep)) throw new Error('chemin refusé'); fs.mkdirSync(path.dirname(to), { recursive: true }); out = { fd: fs.openSync(to, 'w', 0o600) }; n++; } } ok(); } catch (x) { ok(x); } } }); eat.resume();
  try { await pipeline(fs.createReadStream(file, { start: 33, end: size - 17 }), d, zlib.createGunzip(), eat); if (out || buf.length) throw new Error('incomplet'); } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error('Phrase secrète fausse, ou fichier abîmé. Rien n’a été restauré.'); }
  fs.rmSync(dir, { recursive: true, force: true }); fs.renameSync(tmp, dir); return { files: n, extra };
}

module.exports = ({ E, DATA }) => {
  const F = path.join(DATA, 'copie.json'), miss = VARS.filter(k => !E[k]), weak = !miss.length && E.BACKUP_PASS.length < 14, on = !miss.length && !weak; let st = { at: '', size: 0, err: '', tried: 0, day: '', told: '' }, busy = null; try { Object.assign(st, JSON.parse(fs.readFileSync(F, 'utf8'))); } catch (e) { }
  const keep = () => fs.writeFileSync(F, JSON.stringify(st)), days = (a, b) => (Date.parse(b + 'Z') - Date.parse(a + 'Z')) / 864e5;
  const put = (name, file, x) => new Promise((ok, no) => {
    const url = E.BACKUP_URL.replace(/\/+$/, '') + '/' + name, u = new URL(url); if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return no(new Error('BACKUP_URL doit commencer par https://'));
    const r = (u.protocol === 'https:' ? https : http).request(u, { method: 'PUT', timeout: 120000, headers: { ...sign({ method: 'PUT', url, hash: x.hash, id: E.BACKUP_KEY_ID, secret: E.BACKUP_SECRET, region: E.BACKUP_REGION || 'auto', when: new Date() }), 'Content-Length': x.size, 'Content-Type': 'application/octet-stream' } }, res => { let t = ''; res.on('data', b => { if (t.length < 2000) t += b; }); res.on('end', () => res.statusCode < 300 ? ok() : no(new Error({ 403: 'clés refusées par l’hébergeur de copies', 404: 'espace de stockage introuvable, vérifiez BACKUP_URL' }[res.statusCode] || `refus de l’hébergeur de copies (${res.statusCode}${(/<Code>(\w+)/.exec(t) || ['', ''])[1] ? ', ' + /<Code>(\w+)/.exec(t)[1] : ''})`))); });
    r.on('timeout', () => r.destroy(new Error('hébergeur de copies trop lent'))); r.on('error', e => no(e.code ? new Error('hébergeur de copies injoignable') : e)); pipeline(fs.createReadStream(file), r).catch(() => { });
  });
  async function go(now) {
    const tmp = path.join(os.tmpdir(), `copie-${process.pid}-${Date.now()}`); st.tried = Date.now();
    try {
      const x = await pack(DATA, tmp, E.BACKUP_PASS, { 'SECRET_KEY.txt': E.SECRET_KEY || '' }), d = new Date(now.slice(0, 10) + 'T00:00:00Z'), wd = d.getUTCDay(); await put(`jour-${wd || 7}.kali`, tmp, x); if (!wd) await put(`semaine-${Math.floor(d / 6048e5) % 4 + 1}.kali`, tmp, x);
      Object.assign(st, { at: now, day: now.slice(0, 10), size: x.size, err: '', told: '' }); return { ok: true };
    } catch (e) { st.err = String(e.message).slice(0, 200); console.error('copie', st.err); return { ok: false, err: 'La copie n’est pas partie : ' + st.err + '.' }; } finally { fs.rmSync(tmp, { force: true }); keep(); }
  }
  const run = async now => { if (!on) return { ok: false, err: weak ? 'BACKUP_PASS doit compter 14 caractères au moins.' : 'La copie automatique n’est pas activée.' }; if (!busy) busy = go(now).finally(() => { busy = null; }); return busy; };
  /* Une copie par nuit dès 2 h. En cas d'échec, nouvel essai chaque heure, et un seul message d'alerte par panne. */
  const tick = (now, alert) => { if (!on || busy || st.day === now.slice(0, 10) || +now.slice(11, 13) < 2 || Date.now() - st.tried < 36e5) return; run(now).then(r => { if (!st.first) { st.first = now; keep(); } if (!r.ok && !st.told && days(st.at || st.first, now) >= 2) { st.told = now; keep(); alert(r.err); } }); };
  return { run, tick, state: () => ({ on, miss: weak ? ['BACKUP_PASS de 14 caractères au moins'] : miss, at: st.at, size: st.size, err: st.err, fresh: !!st.at && Date.now() - Date.parse(st.at + 'Z') < 3 * 864e5 }) };
};
Object.assign(module.exports, { sign, pack, unpack });
