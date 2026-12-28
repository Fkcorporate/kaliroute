/* Serveur sans dépendance : Node 20 ou plus. Lancement : node server.js
   MULTI=1 ouvre le mode plateforme : un espace séparé par loueur sous /l/<nom>/, avec abonnement et console. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const Core = require('./public/core.js'), Plat = require('./public/plateau.js');
const E = process.env, PORT = E.PORT || 3000, DATA = E.DATA_DIR || path.join(__dirname, 'data'), MULTI = E.MULTI === '1', PFILE = path.join(DATA, 'plateforme.json');
const PROD = E.NODE_ENV === 'production', BASE = (E.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const CPURL = E.CINETPAY_URL || 'https://api-checkout.cinetpay.com/v2', WAURL = E.WA_URL || `https://graph.facebook.com/${E.WA_VERSION || 'v23.0'}`, SMSURL = E.SMS_URL || 'https://api.twilio.com/2010-04-01';
const FNE_HOSTS = (E.FNE_HOSTS || 'dgi.gouv.ci,54.247.95.108').split(',').map(s => s.trim());
fs.mkdirSync(DATA, { recursive: true });
const id = () => crypto.randomBytes(9).toString('hex'), sha = s => crypto.createHash('sha256').update(s).digest('hex'), bad = (m, code = 400) => Object.assign(new Error(m), { user: true, code });
const same = (a, b) => sha(String(a)) === sha(String(b));

/* ---------- Données : un dossier par loueur ---------- */
const write = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); };
const P = Plat.migrate(fs.existsSync(PFILE) ? JSON.parse(fs.readFileSync(PFILE, 'utf8')) : null);
const saveP = () => { if (MULTI) write(PFILE, P); }, spaces = new Map();
function space(slug, company) {
  if (spaces.has(slug)) return spaces.get(slug); const row = MULTI ? P.tenants.find(x => x.slug === slug) : null; if (MULTI && !row) return null;
  const dir = MULTI ? path.join(DATA, 'loueurs', slug) : DATA, f = path.join(dir, 'db.json'); fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
  const fresh = !fs.existsSync(f), db = Core.migrate(fresh ? Core.seed(Core.nowIn(), E.DEMO === '1' && !MULTI) : JSON.parse(fs.readFileSync(f, 'utf8'))), T = { slug, row, dir, db, prefix: MULTI ? `/l/${slug}` : '' };
  if (fresh && E.APP_TZ) db.settings.tz = E.APP_TZ;
  if (fresh && MULTI) { db.settings.company = company; db.settings.modules.network = false; }                       // pas de secours tant que la flotte est un exemple
  db.sessions = db.sessions || {}; db.secrets = db.secrets || {}; db.gpsKey = db.gpsKey || (!MULTI && E.GPS_KEY) || crypto.randomBytes(16).toString('hex');
  T.now = () => Core.nowIn(db.settings.tz); T.save = () => { clearTimeout(T.timer); T.timer = 0; if (!T.dead) write(f, db); }; T.soon = () => { if (!T.timer) T.timer = setTimeout(T.save, 2000); };
  T.backup = () => { if (T.dead) return; const n = path.join(dir, `sauvegarde-${T.now().slice(0, 10)}.json`); if (!fs.existsSync(n)) fs.copyFileSync(f, n); fs.readdirSync(dir).filter(x => x.startsWith('sauvegarde-')).sort().slice(0, -14).forEach(x => fs.unlinkSync(path.join(dir, x))); };
  if (row) Plat.fit(P, row, db); T.save(); T.backup(); spaces.set(slug, T); return T;
}
const all = () => MULTI ? P.tenants.map(x => space(x.slug)) : [space('')];
const openDb = slug => { const T = space(slug); return T && sub(T).state !== 'locked' ? T.db : null; };

/* Abonnement : essai, période payée, délai de grâce, puis blocage des nouvelles opérations. Les données restent lisibles. */
function sub(T) {
  return MULTI ? Plat.sub(P, T.row, Core.nowIn()) : { state: 'ok', limit: 0 };
}
const LOCK = ['book', 'stay', 'stayIn', 'stayExt', 'save', 'out', 'client', 'owner', 'extend'];

/* Clés des services : chiffrées sur le disque, jamais renvoyées au navigateur. */
const KEY = E.SECRET_KEY ? crypto.createHash('sha256').update(E.SECRET_KEY).digest() : null;
const enc = v => { if (!KEY) throw bad('Définissez SECRET_KEY sur le serveur avant d’enregistrer des clés.'); const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv), x = Buffer.concat([c.update(v, 'utf8'), c.final()]); return [iv, c.getAuthTag(), x].map(z => z.toString('base64')).join('.'); };
const sec = (T, k) => { const v = T.db.secrets[k]; if (!v || !KEY) return ''; try { const [iv, tag, x] = v.split('.').map(z => Buffer.from(z, 'base64')), c = crypto.createDecipheriv('aes-256-gcm', KEY, iv); c.setAuthTag(tag); return c.update(x, undefined, 'utf8') + c.final('utf8'); } catch (e) { return ''; } };
const SECRETS = ['cpKey', 'cpSite', 'waToken', 'waPhoneId', 'fneKey', 'fneUrl'], env = k => MULTI ? '' : E[k] || '';
const cpOf = T => { const apikey = sec(T, 'cpKey') || env('CINETPAY_API_KEY'), site_id = sec(T, 'cpSite') || env('CINETPAY_SITE_ID'); return apikey && site_id ? { apikey, site_id } : null; };
const waOf = T => { const k = sec(T, 'waToken') || env('WA_TOKEN'), p = sec(T, 'waPhoneId') || env('WA_PHONE_ID'); return k && p ? { k, p } : null; };
function fneHost(u) { let x; try { x = new URL(u); } catch (e) { throw bad('Adresse FNE invalide.'); } if (!FNE_HOSTS.some(h => x.hostname === h || x.hostname.endsWith('.' + h)) || !/^https?:$/.test(x.protocol)) throw bad('Cette adresse FNE n’est pas autorisée sur ce serveur.'); return u.replace(/\/$/, ''); }

const hash = p => { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(p, s, 64).toString('hex'); }, DUMMY = hash('x');
const check = (p, h) => { const [s, k] = (h || DUMMY).split(':'), a = crypto.scryptSync(String(p), s, 64); return crypto.timingSafeEqual(a, Buffer.from(k, 'hex')) && !!h; };
if (MULTI) { if (!E.SUPER_EMAIL || !E.SUPER_PASSWORD || E.SUPER_PASSWORD.length < 10) { console.error('En mode plateforme, définissez SUPER_EMAIL et SUPER_PASSWORD (10 caractères au moins).'); process.exit(1); } saveP(); }
else {
  const T = space(''); if (!T.db.users.some(u => u.role === 'admin' && u.pass)) {
    const pass = E.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url'), email = (E.ADMIN_EMAIL || 'admin@exemple.com').toLowerCase();
    T.db.users.push({ id: id(), role: 'admin', name: 'Administrateur', email, phone: '', pass: hash(pass), points: 0, at: T.now() }); T.save();
    console.log(`Compte administrateur : ${email}${E.ADMIN_PASSWORD ? '' : `  mot de passe provisoire : ${pass}`}`);
  }
}
all(); setInterval(() => all().forEach(T => T.backup()), 6 * 3600e3).unref();

/* ---------- Outils HTTP ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'", ...(PROD ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) };
const send = (res, code, body, h = {}) => { res.writeHead(code, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const body = (req, max = 12e6) => new Promise((ok, no) => { const a = []; let n = 0; req.on('data', c => { n += c.length; if (n > max) { no(bad('Envoi trop volumineux.', 413)); req.destroy(); } else a.push(c); }); req.on('end', () => ok(Buffer.concat(a).toString('utf8'))); req.on('error', no); });
const isJson = req => { if (!/^application\/json/.test(req.headers['content-type'] || '')) throw bad('Format refusé.', 415); };
const hits = new Map();
function limit(key, max, ms) { const n = Date.now(), a = (hits.get(key) || []).filter(x => n - x < ms); if (a.length >= max) throw bad('Trop de tentatives. Réessayez dans quelques minutes.', 429); a.push(n); hits.set(key, a); if (hits.size > 5000) hits.clear(); }
const ipOf = req => (E.TRUST_PROXY === '1' || PROD) ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress : req.socket.remoteAddress;
const sidOf = (req, n = 'sid') => (new RegExp(`(?:^|;\\s*)${n}=([a-f0-9]{64})`).exec(req.headers.cookie || '') || [])[1];

function who(T, req) { const c = sidOf(req), s = c && T.db.sessions[sha(c)]; return s && s.exp > Date.now() ? s.sup ? { id: 'plateforme', role: 'admin', name: s.sup, email: '', phone: '', points: 0, sup: true } : T.db.users.find(u => u.id === s.u) || null : null; }
function login(T, res, u) {
  const S = T.db.sessions; for (const k in S) if (S[k].exp < Date.now()) delete S[k];
  const k = crypto.randomBytes(32).toString('hex'); S[sha(k)] = { u: u.id, exp: Date.now() + 30 * 864e5 }; res.setHeader('Set-Cookie', `sid=${k}; HttpOnly; SameSite=Lax; Path=${T.prefix}/; Max-Age=2592000${PROD ? '; Secure' : ''}`);
}
const kill = (T, uid, except) => { for (const k in T.db.sessions) if (T.db.sessions[k].u === uid && k !== except) delete T.db.sessions[k]; };
const state = (T, me) => { const staff = Core.isStaff(me), s = sub(T); return { ...Core.view(T.db, me, T.now()), online: !!cpOf(T), sub: staff ? s : { state: s.state }, ...(staff ? { auto: { wa: !!waOf(T), sms: !!E.SMS_SID }, multi: MULTI, ...(MULTI ? { sup: !!me.sup, news: Plat.newsOf(P, Core.nowIn()), ...(me.role === 'admin' ? { abo: Plat.aboOf(P, T.row, T.db, !!PCP) } : {}) } : {}), requests: P.requests.filter(r => r.a === T.slug || r.b === T.slug).slice(-60) } : {}) }; };
const passOk = p => { if (typeof p !== 'string' || p.length < 8 || p.length > 200) throw bad('Le mot de passe doit compter au moins 8 caractères.'); return p; };
const mail = e => { e = String(e || '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 120) throw bad('Adresse e-mail invalide.'); return e; };
const file = T => d => { const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(d), n = id() + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]); fs.writeFileSync(path.join(T.dir, 'files', n), Buffer.from(m[2], 'base64')); return '/files/' + n; };
const boss = me => { if (!me || me.role !== 'admin') throw bad('Réservé à l’administrateur.', 403); }, crew = me => { if (!Core.isStaff(me)) throw bad('Action non autorisée.', 403); };

/* ---------- Comptes ---------- */
const AUTH = {
  register(T, p, me, req, res) {
    limit('reg:' + ipOf(req), 8, 3600e3); const db = T.db, email = mail(p.email), name = String(p.name || '').trim().slice(0, 80); if (!name) throw bad('Indiquez votre nom.');
    if (db.users.some(u => u.email === email)) throw bad('Un compte existe déjà avec cette adresse.');
    const u = { id: id(), role: 'client', name, email, phone: String(p.phone || '').slice(0, 30), birth: '', pass: hash(passOk(p.pass)), points: 0, at: T.now(), lic: null }; db.users.push(u); login(T, res, u); return u;
  },
  login(T, p, me, req, res) {
    const email = String(p.email || '').trim().toLowerCase(), k = `m:${T.slug}:${email}`; limit('ip:' + ipOf(req), 30, 9e5); limit(k, 8, 9e5);
    const u = T.db.users.find(x => x.email && x.email === email); if (!check(p.pass, u && u.pass)) throw bad('Adresse ou mot de passe incorrect.', 401); hits.delete(k); login(T, res, u); return u;
  },
  logout(T, p, me, req, res) { const c = sidOf(req); if (c) delete T.db.sessions[sha(c)]; res.setHeader('Set-Cookie', `sid=; Path=${T.prefix}/; Max-Age=0`); return null; },
  password(T, p, me, req) { if (!me) throw bad('Connectez-vous.', 401); limit('pw:' + me.id, 8, 9e5); if (!check(p.old, me.pass)) throw bad('Mot de passe actuel incorrect.'); me.pass = hash(passOk(p.pass)); kill(T, me.id, sha(sidOf(req))); return me; },
  staff(T, p, me) {
    boss(me); if (MULTI && !p.owner) Plat.teamGuard(P, T.row, T.db); const db = T.db, email = mail(p.email); if (db.users.some(u => u.email === email && u.id !== p.owner)) throw bad('Cette adresse est déjà utilisée.');
    if (p.owner) { const o = db.users.find(u => u.id === p.owner && u.role === 'owner'); if (!o) throw bad('Propriétaire introuvable.'); o.email = email; o.pass = hash(passOk(p.pass)); kill(T, o.id); return me; }
    if (!String(p.name || '').trim()) throw bad('Indiquez le nom.'); db.users.push({ id: id(), role: p.role === 'admin' ? 'admin' : 'agent', name: String(p.name).trim().slice(0, 80), email, phone: '', pass: hash(passOk(p.pass)), points: 0, at: T.now() }); return me;
  },
  staffRemove(T, p, me) { boss(me); const i = T.db.users.findIndex(u => u.id === p.id && Core.isStaff(u)); if (i < 0 || p.id === me.id) throw bad('Suppression impossible.'); kill(T, p.id); T.db.users.splice(i, 1); return me; },
  resetPass(T, p, me) { boss(me); const u = T.db.users.find(x => x.id === p.id); if (!u || !u.email) throw bad('Compte sans adresse e-mail.'); u.pass = hash(passOk(p.pass)); kill(T, u.id); return me; },
  /* Mon abonnement, côté loueur */
  subClaim(T, p, me) { boss(me); if (!MULTI) throw bad('Pas d’abonnement ici.'); Plat.claim(P, T.row, { ...p, online: false }, me.name, Core.nowIn(), id); saveP(); return me; },
  subHelp(T, p, me) { boss(me); if (!MULTI) throw bad('Pas d’abonnement ici.'); T.row.noHelp = !p.on; if (!p.on) for (const k in T.db.sessions) if (T.db.sessions[k].sup) delete T.db.sessions[k]; saveP(); return me; },
  secrets(T, p, me) { boss(me); for (const k of SECRETS) { const v = String(p[k] || '').trim().slice(0, 900); if (!v) continue; if (v === '-') { delete T.db.secrets[k]; continue; } if (k === 'fneUrl') fneHost(v); T.db.secrets[k] = enc(v); } return me; }
};
const post = async (url, headers, data, ms = 20000) => { const r = await fetch(url, { method: 'POST', redirect: 'error', headers, body: data, signal: AbortSignal.timeout(ms) }), t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { } return { ok: r.ok, code: r.status, j }; };
const JSONH = { 'Content-Type': 'application/json', Accept: 'application/json' };

/* ---------- Paiement en ligne CinetPay : l'argent va sur le compte du loueur ---------- */
const cp = async (T, route, data) => (await post(CPURL + route, JSONH, JSON.stringify({ ...cpOf(T), ...data }))).j;
async function verify(T, txn) {                                                // on ne croit jamais la notification : on interroge CinetPay
  if (!cpOf(T)) return;
  for (const b of files(T)) { const p = b.payments.find(x => x.id === txn && x.method === 'online'); if (!p || p.status === 'ok') continue;
    const j = await cp(T, '/payment/check', { transaction_id: txn }), d = j.data || {};
    if (j.code === '00' && d.status === 'ACCEPTED' && Number(d.amount) >= (p.whole || p.amount) && d.currency === 'XOF') Core.confirmPayment(T.db, b.id, p.id, d.operator_id || txn); else if (d.status === 'REFUSED') Core.settle(T.db, b, p, 'refused'); T.save(); }
}

/* Abonnement payé en ligne : l'argent va sur le compte de la plateforme. */
const PCP = E.PLATFORM_CINETPAY_API_KEY && E.PLATFORM_CINETPAY_SITE_ID ? { apikey: E.PLATFORM_CINETPAY_API_KEY, site_id: E.PLATFORM_CINETPAY_SITE_ID } : null;
const pcp = async (route, data) => (await post(CPURL + route, JSONH, JSON.stringify({ ...PCP, ...data }))).j;
async function verifySub(txn) {
  const c = P.claims.find(x => x.id === txn && x.status === 'online'); if (!PCP || !c) return; const j = await pcp('/payment/check', { transaction_id: txn }), d = j.data || {}; if (c.status !== 'online') return;
  if (j.code === '00' && d.status === 'ACCEPTED' && Number(d.amount) >= c.amount && d.currency === 'XOF') { c.ref = String(d.operator_id || txn).slice(0, 60); Plat.settle(P, c, null, Core.nowIn(), id); refit(c.slug); P.log.push({ at: Core.nowIn(), who: 'Paiement en ligne', text: `Abonnement payé : ${c.amount} F`, slug: c.slug }); } else if (d.status === 'REFUSED') c.status = 'no'; saveP();
}
const refit = slug => { for (const T of all()) if (T && (!slug || T.slug === slug)) { Plat.fit(P, T.row, T.db); T.save(); } };

/* ---------- Actions qui parlent à un service extérieur ou à un autre loueur ---------- */
const files = T => [...T.db.bookings, ...T.db.stays];                         // locations de véhicules et séjours
const by = (a, k) => a.find(x => x.id === k);
const ASYNC = {
  async payOnline(T, p, me) {
    if (!cpOf(T)) throw bad('Le paiement en ligne n’est pas activé.'); if (!me) throw bad('Connectez-vous.', 401);
    const amount = Math.ceil(Number(p.amount) / 5) * 5, r = Core.act(T.db, T.db.users.find(u => u.id === me.id && u.role === 'client'), p.pack ? 'stayPay' : 'pay', { id: p.id, amount, method: 'online', ref: 'en attente', online: true }, { now: T.now(), id }), b = by(files(T), r.on || p.id); T.save();
    const j = await cp(T, '/payment', { transaction_id: r.id, amount, currency: 'XOF', description: 'Location ' + b.ref, notify_url: BASE + T.prefix + '/api/cinetpay', return_url: BASE + T.prefix + '/api/retour', channels: 'ALL' }).catch(() => null);
    if (!j || !j.data || !j.data.payment_url) { for (const x of files(T)) x.payments = x.payments.filter(y => y.id !== r.id && !(y.twin && y.twin.p === r.id)); throw bad('Le service de paiement ne répond pas. Réessayez ou choisissez un autre moyen.', 502); } return { url: j.data.payment_url };
  },
  async subPay(T, p, me) {
    boss(me); if (!MULTI || !PCP) throw bad('Le paiement en ligne de l’abonnement n’est pas activé.'); limit('sp:' + T.slug, 10, 36e5); const c = Plat.claim(P, T.row, { ...p, online: true }, me.name, Core.nowIn(), id); saveP();
    const j = await pcp('/payment', { transaction_id: c.id, amount: c.amount, currency: 'XOF', description: 'Abonnement ' + T.slug, notify_url: BASE + '/plateforme/cinetpay', return_url: BASE + '/plateforme/retour', channels: 'ALL' }).catch(() => null);
    if (!j || !j.data || !j.data.payment_url) { c.status = 'no'; saveP(); throw bad('Le service de paiement ne répond pas. Réessayez ou déclarez un autre paiement.', 502); } return { url: j.data.payment_url };
  },
  async fne(T, p, me) {
    crew(me); const b = by(files(T), p.id), key = sec(T, 'fneKey'), url = sec(T, 'fneUrl'); if (!b || b.status !== 'done') throw bad('La facture se certifie à la fin de la location ou du séjour.'); if (!key || !url) throw bad('Enregistrez d’abord votre clé FNE dans Réglages.');
    if (b.fne) throw bad('Cette facture est déjà certifiée.'); if (b.fneWait) throw bad('Un envoi est resté sans réponse. Vérifiez sur le portail FNE avant de recommencer.'); const data = Core.invoice(T.db, b, p); b.fneWait = T.now(); T.save();
    let r; try { r = await post(fneHost(url) + '/external/invoices/sign', { ...JSONH, Authorization: 'Bearer ' + key }, JSON.stringify(data), 30000); } catch (e) { throw bad('La DGI n’a pas répondu. Vérifiez sur le portail FNE si la facture existe avant de recommencer.', 502); }
    if (r.code >= 500) throw bad('La plateforme FNE est en erreur. Vérifiez sur le portail avant de recommencer.', 502); delete b.fneWait; if (!r.ok || !r.j.reference) throw bad('Refus de la DGI : ' + String(r.j.message || r.code).slice(0, 200));
    const v = r.j.invoice || {}; b.fne = { id: v.id || '', ref: String(r.j.reference), token: String(r.j.token || ''), ncc: String(r.j.ncc || ''), at: T.now(), left: r.j.balance_sticker ?? null, items: (v.items || []).map(i => ({ id: i.id, quantity: i.quantity })) }; delete b.fneStale; return { ref: b.fne.ref, left: b.fne.left };
  },
  async fneRefund(T, p, me) {
    boss(me); const b = by(files(T), p.id), key = sec(T, 'fneKey'), url = sec(T, 'fneUrl'); if (!b || !b.fne || !b.fne.id || !key) throw bad('Aucune facture à annuler.'); if (b.fneWait) throw bad('Un envoi est resté sans réponse. Vérifiez sur le portail FNE.'); b.fneWait = T.now(); T.save();
    let r; try { r = await post(`${fneHost(url)}/external/invoices/${encodeURIComponent(b.fne.id)}/refund`, { ...JSONH, Authorization: 'Bearer ' + key }, JSON.stringify({ items: b.fne.items }), 30000); } catch (e) { throw bad('La DGI n’a pas répondu. Vérifiez sur le portail FNE avant de recommencer.', 502); }
    if (r.code >= 500) throw bad('La plateforme FNE est en erreur. Vérifiez sur le portail avant de recommencer.', 502); delete b.fneWait; if (!r.ok) throw bad('Refus de la DGI : ' + String(r.j.message || r.code).slice(0, 200)); b.fneOld = [...(b.fneOld || []), { ref: b.fne.ref, credit: String(r.j.reference || ''), at: T.now() }]; b.fne = null; delete b.fneStale; return {};
  },
  async fneClear(T, p, me) { boss(me); const b = by(files(T), p.id); if (b) delete b.fneWait; return {}; },
  async netSearch(T, p, me) { crew(me); net(T); return Core.Reseau.search(P.tenants.map(x => x.slug), openDb, T.slug, p.id, T.now()); },
  async netAsk(T, p, me) { crew(me); net(T); const r = Core.Reseau.ask(P, P.tenants.map(x => x.slug), openDb, T.slug, p.id, p.pick || {}, T.now(), id()); saveP(); return { id: r.id }; },
  async netReply(T, p, me) { crew(me); net(T); try { const r = Core.Reseau.reply(P, openDb, T.slug, p.id, !!p.ok, T.now(), id); space(r.a).save(); return { status: r.status }; } finally { saveP(); } },
  async botTest(T, p, me) { crew(me); return { text: Core.talk(T.db, 'essai:' + me.id, p.text, T.now(), id, BASE + T.prefix + '/') }; }
};
const net = T => { if (!MULTI) throw bad('Le réseau de secours demande le mode plateforme, avec plusieurs loueurs.'); if (!T.db.settings.modules.network) throw bad('Activez le réseau de secours dans Réglages.'); if (sub(T).state === 'locked') throw bad('Abonnement expiré.', 402); };

/* ---------- WhatsApp et SMS ---------- */
const intl = n => { n = String(n).replace(/\D/g, '').replace(/^00/, ''); return /^0\d{9}$/.test(n) ? '225' + n : n; };
const wa = (w, data) => post(`${WAURL}/${encodeURIComponent(w.p)}/messages`, { ...JSONH, Authorization: 'Bearer ' + w.k }, JSON.stringify({ messaging_product: 'whatsapp', ...data }));
async function deliver(T, o) {
  const w = waOf(T); if (w) { const r = await wa(w, { to: intl(o.to), type: 'template', template: { name: o.tpl, language: { code: 'fr' }, components: [{ type: 'body', parameters: o.vars.map(v => ({ type: 'text', text: String(v) })) }] } }); if (r.ok) return 'whatsapp'; o.err = String((r.j.error || {}).message || r.code).slice(0, 160); }
  if (E.SMS_SID) { const r = await post(`${SMSURL}/Accounts/${E.SMS_SID}/Messages.json`, { Authorization: 'Basic ' + Buffer.from(`${E.SMS_SID}:${E.SMS_TOKEN}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ To: '+' + intl(o.to), From: E.SMS_FROM || '', Body: o.text })); if (r.ok) return 'sms'; o.err = String(r.j.message || r.code).slice(0, 160); } return '';
}
let ticking = false;
async function tick() {
  if (ticking) return; ticking = true;
  try { if (PCP) for (const c of P.claims.filter(x => x.status === 'online')) { const age = Core.t(Core.nowIn()) - Core.t(c.at); if (age > 864e5) { c.status = 'no'; saveP(); } else if (age > 3e5) await verifySub(c.id).catch(() => { }); }
    for (const T of all()) { if (sub(T).state === 'locked') continue; const n = Core.remind(T.db, T.now(), id).length; let ch = n;
    if (T.db.settings.modules.reminders && T.db.settings.autoSend && (waOf(T) || E.SMS_SID)) for (const o of T.db.outbox.filter(x => x.status === 'todo').slice(0, 20)) { o.tries++; ch = 1; let via = ''; try { via = await deliver(T, o); } catch (e) { o.err = 'service injoignable'; } if (via) { o.status = 'sent'; o.via = via; o.sentAt = T.now(); } else if (o.tries >= 3) o.status = 'fail'; }
    for (const b of files(T)) for (const p of b.payments) if (p.status === 'online' && cpOf(T) && Core.t(T.now()) - Core.t(p.at) > 3e5) { if (Core.t(T.now()) - Core.t(p.at) > 864e5) { Core.settle(T.db, b, p, 'refused'); ch = 1; } else await verify(T, p.id).catch(() => { }); }
    if (ch) T.save(); } } catch (e) { console.error('rappels', e.message); } finally { ticking = false; }
}
setInterval(tick, +E.TICK_MS || 6e4).unref();
async function listen(w, mid) {                                                // message vocal : téléchargement puis transcription par un service compatible
  if (!E.TRANSCRIBE_URL) return ''; const H = { Authorization: 'Bearer ' + w.k }, m = await (await fetch(`${WAURL}/${encodeURIComponent(mid)}`, { headers: H, signal: AbortSignal.timeout(15000) })).json(); if (!m.url || (m.file_size || 0) > 5e6) return '';
  const a = await (await fetch(m.url, { headers: H, signal: AbortSignal.timeout(20000) })).arrayBuffer(), f = new FormData(); f.append('file', new Blob([a], { type: 'audio/ogg' }), 'message.ogg'); f.append('model', E.TRANSCRIBE_MODEL || 'whisper-1'); f.append('language', 'fr');
  const r = await fetch(E.TRANSCRIBE_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + (E.TRANSCRIBE_KEY || '') }, body: f, signal: AbortSignal.timeout(60000) }); return r.ok ? String((await r.json()).text || '') : '';
}
const seenMsg = new Set();
async function inbound(j) {
  for (const en of j.entry || []) for (const c of en.changes || []) { const v = c.value || {}, pid = String((v.metadata || {}).phone_number_id || ''), T = pid && all().find(x => (waOf(x) || {}).p === pid); if (!T || !T.db.settings.modules.voice || sub(T).state === 'locked') continue; const w = waOf(T);
    for (const m of v.messages || []) { if (seenMsg.has(m.id)) continue; seenMsg.add(m.id); if (seenMsg.size > 5000) seenMsg.clear(); try { limit('wa:' + m.from, 20, 36e5); } catch (e) { continue; }
      let text = m.type === 'text' ? m.text.body : ''; if (m.type === 'audio') text = await listen(w, m.audio.id).catch(() => ''); const out = text ? Core.talk(T.db, String(m.from), text, T.now(), id, BASE + T.prefix + '/') : 'Je n’ai pas pu écouter ce message. Écrivez votre demande, par exemple : un 4x4 vendredi pour trois jours.'; T.save(); await wa(w, { to: m.from, type: 'text', text: { body: out } }); } }
}

/* ---------- Plateforme : inscription des loueurs et console ---------- */
const BOSS = { id: 'titulaire', name: E.SUPER_NAME || 'Titulaire', email: E.SUPER_EMAIL || '', boss: true };
const pMe = req => { const c = sidOf(req, 'psid'), s = c && P.sessions[sha(c)]; if (!s) return null; if (typeof s === 'number') return s > Date.now() ? BOSS : null; if (s.exp < Date.now()) return null; if (s.u === BOSS.id) return BOSS; const u = P.team.find(x => x.id === s.u); return u && !u.off ? u : null; };
const pKill = (uid, except) => { for (const k in P.sessions) if (P.sessions[k].u === uid && k !== except) delete P.sessions[k]; };
/* Points à régler avant d'ouvrir, vérifiés sur le serveur lui-même. */
const ready = () => { const s = P.site, ago = P.done.backup ? (Core.t(Core.nowIn()) - Core.t(P.done.backup)) / Core.D : 1e9; return [
  ['Adresse publique en https', /^https:\/\//.test(BASE) && !/localhost|127\./.test(BASE), 'Variable BASE_URL sur l’hébergeur.', ''], ['Mode production', PROD, 'Variable NODE_ENV=production : cookies protégés, connexion chiffrée imposée.', ''], ['Clé de chiffrement', !!KEY, 'Variable SECRET_KEY : protège les clés de paiement de vos clients.', ''], ['Disque pour les données', !!E.DATA_DIR, 'Variable DATA_DIR vers le disque permanent, sinon tout s’efface à chaque mise à jour.', ''],
  ['Formules et prix vérifiés', !!P.done.plans, 'Les prix fournis sont des exemples.', 'formules'], ['Moyen de vous payer', !!(P.payInfo || PCP), 'Vos numéros Mobile Money, affichés à vos clients.', 'formules'], ['Contact affiché', !!(s.phone || s.whatsapp || s.email), 'Téléphone, WhatsApp ou e-mail sur votre page.', 'page'], ['Mentions légales, confidentialité et conditions', !!(s.legal && s.privacy && s.terms), 'Textes à faire relire par un juriste.', 'page'], ['Sauvegarde de moins de 30 jours', ago < 30, 'Gardez-en une copie hors du serveur.', 'journal']
].map(([label, ok, help, go]) => ({ label, ok, help, go })); };
const pState = me => Plat.view(P, me, Core.nowIn(), w => Plat.real(space(w.slug).db), { ready: ready(), online: !!PCP });
const psid = (res, req, uid) => { const k = crypto.randomBytes(32).toString('hex'); for (const s in P.sessions) if ((P.sessions[s].exp || P.sessions[s]) < Date.now()) delete P.sessions[s]; P.sessions[sha(k)] = { u: uid, exp: Date.now() + 7 * 864e5 }; res.setHeader('Set-Cookie', `psid=${k}; HttpOnly; SameSite=Strict; Path=/plateforme/; Max-Age=604800${PROD ? '; Secure' : ''}`); req.headers.cookie = 'psid=' + k; };
const firstAdmin = T => T.db.users.find(u => u.role === 'admin' && u.email === T.row.email) || T.db.users.find(u => u.role === 'admin');
const addAdmin = (w, pass) => { const T = space(w.slug, w.name); T.db.settings.phone = w.phone; const u = { id: id(), role: 'admin', name: w.contact, email: w.email, phone: w.phone, pass, points: 0, at: T.now() }; T.db.users.push(u); T.save(); return [T, u]; };
const OPEN = {                                                                 // sans être connecté à la console
  signup(p, req, res) { if (!P.signup) throw bad('Les inscriptions sont fermées pour le moment. Contactez-nous.'); limit('su:' + ipOf(req), 5, 3600e3); const pass = hash(passOk(p.pass)), [T, u] = addAdmin(Plat.newTenant(P, p, Core.nowIn()), pass); login(T, res, u); T.save(); return { url: T.prefix + '/#g-jour' }; },
  enter(p, req, res) {                                                         // un loueur retrouve son espace avec son adresse e-mail
    const email = String(p.email || '').trim().toLowerCase(); limit('ip:' + ipOf(req), 30, 9e5); limit('en:' + email, 8, 9e5); const L = []; for (const T of all()) { const u = T.db.users.find(x => x.email && x.email === email && (Core.isStaff(x) || x.role === 'owner')); if (u) L.push([T, u]); }
    if (!L.length) check(p.pass, null); const x = L.slice(0, 5).find(([, u]) => check(p.pass, u.pass)); if (!x) throw bad('Adresse ou mot de passe incorrect.', 401); hits.delete('en:' + email); login(x[0], res, x[1]); x[0].save(); return { url: x[0].prefix + (x[1].role === 'owner' ? '/#proprietaire' : '/#g-jour') };
  },
  login(p, req, res) { const email = String(p.email || '').trim().toLowerCase(); limit('sa:' + ipOf(req), 8, 9e5); limit('se:' + email, 8, 9e5); const sup = same(email, E.SUPER_EMAIL.toLowerCase()), u = P.team.find(x => x.email === email), ok = sup ? same(p.pass || '', E.SUPER_PASSWORD) : check(p.pass, u && u.pass); if (!ok || !sup && u.off) throw bad('Adresse ou mot de passe incorrect.', 401); hits.delete('se:' + email); psid(res, req, sup ? BOSS.id : u.id); },
  logout(p, req, res) { const c = sidOf(req, 'psid'); if (c) delete P.sessions[sha(c)]; res.setHeader('Set-Cookie', 'psid=; Path=/plateforme/; Max-Age=0'); req.headers.cookie = ''; }
};
function platAct(me, action, p, req, res) {
  const need = k => { if (!Plat.can(me, k)) throw bad('Votre profil ne permet pas cette action.', 403); }, T = () => { const t = space(String(p.slug)); if (!t) throw bad('Client introuvable.'); return t; }, log = (text, slug) => P.log.push({ at: Core.nowIn(), who: me.name, text, slug });
  if (action === 'mypass') { if (me.boss) throw bad('Votre mot de passe se change sur l’hébergeur, variable SUPER_PASSWORD.'); limit('mp:' + me.id, 8, 9e5); if (!check(p.old, me.pass)) throw bad('Mot de passe actuel incorrect.'); me.pass = hash(passOk(p.pass)); pKill(me.id, sha(sidOf(req, 'psid'))); return; }
  if (action === 'help') {                                                     // entrer chez un client : une heure, visible dans son journal
    need('acces'); const t = T(); if (t.row.noHelp) throw bad('Ce client a refusé l’accès de l’assistance à son espace.', 403); const k = crypto.randomBytes(32).toString('hex'), name = 'Assistance, ' + me.name; t.db.sessions[sha(k)] = { u: 'plateforme', sup: name, by: me.id, exp: Date.now() + 36e5 }; t.db.log.push({ at: t.now(), who: name, text: 'Entrée de l’assistance dans l’espace' }); t.save(); log(`Entrée dans l’espace de ${t.row.name}`, t.slug);
    res.setHeader('Set-Cookie', `sid=${k}; HttpOnly; SameSite=Lax; Path=${t.prefix}/; Max-Age=3600${PROD ? '; Secure' : ''}`); return { url: t.prefix + '/#g-jour' };
  }
  if (action === 'newpass') { need('acces'); const t = T(), u = firstAdmin(t); if (t.row.noHelp && !me.boss) throw bad('Ce client a refusé l’accès de l’assistance.', 403); if (!u) throw bad('Aucun administrateur dans cet espace.'); u.pass = hash(passOk(p.pass)); kill(t, u.id); t.db.log.push({ at: t.now(), who: 'Assistance, ' + me.name, text: `Nouveau mot de passe pour ${u.name}` }); t.save(); log(`Nouveau mot de passe pour ${t.row.name}`, t.slug); return { email: u.email }; }
  const ctx = { now: Core.nowIn(), id, superMail: E.SUPER_EMAIL }; let pass; if (action === 'create' || action === 'team' && p.pass) pass = hash(passOk(p.pass)); if (action === 'team') ctx.pass = pass;
  const dead = action === 'drop' ? T() : null, r = Plat.act(P, me, action, p, ctx);
  if (action === 'create') { const [t] = addAdmin(r, pass); return { slug: t.slug, email: t.row.email, url: BASE + t.prefix + '/' }; }
  if (dead) { dead.dead = true; clearTimeout(dead.timer); spaces.delete(dead.slug); fs.rmSync(dead.dir, { recursive: true, force: true }); }
  if (action === 'team' && p.id && pass || action === 'teamOff' || action === 'teamDel') pKill(p.id); if (['teamOff', 'teamDel', 'team'].includes(action) && p.id) { const u = P.team.find(x => x.id === p.id); if (!Plat.can(u && !u.off ? u : null, 'acces')) for (const t of all()) for (const k in t.db.sessions) if (t.db.sessions[k].by === p.id) { delete t.db.sessions[k]; t.save(); } }
  if (['tenant', 'claim'].includes(action)) refit(action === 'tenant' ? p.slug : (P.claims.find(c => c.id === p.id) || {}).slug); if (action === 'plan') refit(); return r;
}

/* ---------- Routes ---------- */
const OFF = ['out', 'in', 'sign', 'message', 'note', 'incident', 'fine', 'move', 'guests', 'stayIn', 'stayOut', 'clean'];         // actions acceptées après une coupure réseau
async function route(req, res) {
  const url = new URL(req.url, 'http://x'); let U = url.pathname; const stat = (rel, h) => { if (!/^[a-z0-9.-]+$/i.test(rel) || !fs.existsSync(path.join(__dirname, 'public', rel))) throw bad('Page introuvable.', 404); send(res, 200, fs.readFileSync(path.join(__dirname, 'public', rel)), { 'Content-Type': TYPES[path.extname(rel)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...h }); };
  if (U === '/sante') return send(res, 200, { ok: true });
  if (U === '/webhook/whatsapp') {
    if (req.method === 'GET') { if (E.WA_VERIFY && same(url.searchParams.get('hub.verify_token'), E.WA_VERIFY)) return send(res, 200, String(url.searchParams.get('hub.challenge') || '').replace(/[^\w-]/g, ''), { 'Content-Type': 'text/plain' }); throw bad('Refusé.', 403); }
    const raw = await body(req, 1e6), sig = 'sha256=' + crypto.createHmac('sha256', E.WA_APP_SECRET || crypto.randomBytes(32)).update(raw).digest('hex'); if (!same(req.headers['x-hub-signature-256'] || '', sig)) throw bad('Signature refusée.', 403); const j = JSON.parse(raw); send(res, 200, { ok: true }); inbound(j).catch(e => console.error('WhatsApp', e.message)); return;
  }
  let T;
  if (MULTI) {
    if (U === '/plateforme/api' && req.method === 'POST') { isJson(req); const { action, p } = JSON.parse(await body(req, 2e5)); let result; if (Object.hasOwn(OPEN, action)) result = OPEN[action](p || {}, req, res); else { const me = pMe(req); if (!me) throw bad('Connectez-vous.', 401); limit('pa:' + me.id, 240, 6e4); result = platAct(me, String(action), p || {}, req, res); } saveP(); return send(res, 200, { result, state: pState(['signup', 'enter'].includes(action) ? null : pMe(req)) }); }
    if (U === '/plateforme/api' || U === '/plateforme/api/console') return send(res, 200, pState(U.endsWith('console') ? pMe(req) : null));
    if (U === '/plateforme/sauvegarde') { const me = pMe(req); if (!me || !me.boss) throw bad('Réservé au titulaire de la plateforme.', 403); P.done.backup = Core.nowIn(); P.log.push({ at: Core.nowIn(), who: me.name, text: 'Sauvegarde téléchargée', slug: '' }); saveP(); const { sessions, ...x } = P; return send(res, 200, { plateforme: { ...x, team: x.team.map(({ pass, ...u }) => u) }, loueurs: Object.fromEntries(all().map(T => { const { sessions, secrets, gpsKey, ...d } = T.db; return [T.slug, { ...d, users: d.users.map(({ pass, ...u }) => u) }]; })) }, { 'Content-Disposition': `attachment; filename="plateforme-${Core.day(Core.nowIn())}.json"` }); }
    if (U === '/plateforme/cinetpay' || U === '/plateforme/retour') { let txn = url.searchParams.get('transaction_id') || ''; if (req.method === 'POST') { const f = new URLSearchParams(await body(req, 1e5)); txn = f.get('cpm_trans_id') || f.get('transaction_id') || txn; } const c = /^[a-f0-9]{18}$/.test(txn) && P.claims.find(x => x.id === txn); if (c) { limit('cp:' + ipOf(req), 60, 6e4); await verifySub(txn).catch(e => console.error('CinetPay', e.message)); } return U === '/plateforme/retour' ? send(res, 303, '', { Location: c ? `/l/${c.slug}/#g-abonnement` : '/' }) : send(res, 200, { ok: true }); }
    const m = /^\/l\/([a-z0-9-]{1,40})(\/.*)?$/.exec(U); if (!m) { if (req.method !== 'GET' && req.method !== 'HEAD') throw bad('Méthode refusée.', 405); return stat(U === '/' ? 'plateforme.html' : U === '/console' ? 'console.html' : U.slice(1)); }
    T = space(m[1]); if (!T) throw bad('Loueur introuvable.', 404); if (!m[2]) return send(res, 301, '', { Location: `/l/${m[1]}/` }); U = m[2];
  } else T = space('');
  const db = T.db;
  if (U === '/api/cinetpay' || U === '/api/retour') {
    let txn = url.searchParams.get('transaction_id') || ''; if (req.method === 'POST') { const f = new URLSearchParams(await body(req, 1e5)); txn = f.get('cpm_trans_id') || f.get('transaction_id') || txn; }
    if (/^[a-f0-9]{18}$/.test(txn)) { limit('cp:' + ipOf(req), 60, 6e4); await verify(T, txn).catch(e => console.error('CinetPay', e.message)); }
    return U === '/api/retour' ? send(res, 303, '', { Location: T.prefix + '/#locations' }) : send(res, 200, { ok: true });
  }
  if (U === '/api/gps' && req.method === 'POST') {                             // boîtiers GPS : { cle, plaque, lat, lng, vitesse }
    const p = JSON.parse(await body(req, 1e4)); if (typeof p.cle !== 'string' || !same(p.cle, db.gpsKey)) throw bad('Clé refusée.', 403);
    const v = db.vehicles.find(x => x.plate.toUpperCase() === String(p.plaque).toUpperCase()), lat = Number(p.lat), lng = Number(p.lng); if (!v || p.lat == null || p.lng == null || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180) || (!lat && !lng)) throw bad('Position invalide.');
    const at = Core.isDT(p.heure) && p.heure <= T.now() ? p.heure : T.now(); Core.gpsPoint(db, v.id, { lat, lng, speed: Math.max(0, Math.round(Number(p.vitesse) || 0)) }, at, id()); T.soon(); return send(res, 200, { ok: true });
  }
  if (U === '/api/state') { Core.sweep(db, T.now()); return send(res, 200, state(T, who(T, req))); }
  if (U === '/api' && req.method === 'POST') {
    isJson(req); const { action, p, at, key } = JSON.parse(await body(req)); let me = who(T, req), result; if (me && me.sup && ['staff', 'staffRemove', 'resetPass', 'secrets', 'password', 'subClaim', 'subPay', 'subHelp', 'payout'].includes(action)) throw bad('L’assistance ne peut pas faire cette action. Elle revient au client.', 403);
    if (Object.hasOwn(AUTH, action)) me = AUTH[action](T, p || {}, me, req, res);
    else {
      limit('a:' + ipOf(req), 240, 6e4); if (LOCK.includes(action) && sub(T).state === 'locked') throw bad(Core.isStaff(me) ? 'Abonnement expiré. Renouvelez-le pour continuer.' : 'Les réservations en ligne sont suspendues. Contactez l’agence.', 402);
      if (Object.hasOwn(ASYNC, action)) { try { result = await ASYNC[action](T, p || {}, me); } finally { T.save(); } }
      else {
        let now = T.now(), k = typeof key === 'string' && /^[a-f0-9]{18}$/.test(key) && me ? me.id + key : ''; if (k && db.done.includes(k)) return send(res, 200, { state: state(T, me) });
        if (at && Core.isStaff(me) && OFF.includes(action) && Core.isDT(at) && at <= now && Core.t(now) - Core.t(at) < 7 * Core.D) now = at;
        if (p) delete p.online; if (MULTI) Plat.guard(P, T.row, db, action, p); result = Core.act(db, me, action, p, { now, id, file: file(T), limit: MULTI ? Plat.seats(P, T.row, db) : 0 }); if (MULTI && action === 'settings') Plat.fit(P, T.row, db); if (k) { db.done.push(k); if (db.done.length > 1000) db.done.splice(0, 300); }
      }
    }
    T.save(); return send(res, 200, { result, state: state(T, me) });
  }
  if (U === '/api/sauvegarde') { const me = who(T, req); boss(me); if (me.sup) throw bad('L’assistance ne télécharge pas les données d’un client.', 403); const { sessions, secrets, gpsKey, ...d } = db; return send(res, 200, { ...d, users: d.users.map(({ pass, ...u }) => u) }, { 'Content-Disposition': `attachment; filename="sauvegarde-${T.now().slice(0, 10)}.json"` }); }
  if (U.startsWith('/files/')) {
    const n = U.slice(7); if (!/^[a-f0-9]+\.(jpg|png|webp)$/.test(n)) throw bad('Introuvable.', 404); const me = who(T, req), f = '/files/' + n, pub = db.vehicles.some(v => v.photo === f) || db.homes.some(h => h.photos.includes(f));
    if (!pub) { const mine = me && (Core.isStaff(me) || JSON.stringify(me.role === 'owner' ? Core.ownerReport(db, me.id) : [me.lic, files(T).filter(b => b.userId === me.id), db.incidents.filter(i => db.bookings.some(b => b.id === i.bookingId && b.userId === me.id))]).includes(f)); if (!mine) throw bad('Introuvable.', 404); }
    const full = path.join(T.dir, 'files', n); if (!fs.existsSync(full)) throw bad('Introuvable.', 404); return send(res, 200, fs.readFileSync(full), { 'Content-Type': TYPES[path.extname(n)], 'Cache-Control': pub ? 'public, max-age=86400' : 'private, no-store' });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') throw bad('Méthode refusée.', 405);
  stat(U === '/' ? 'index.html' : U.slice(1));
}
const server = http.createServer((req, res) => route(req, res).catch(e => { if (!e.user && !(e instanceof SyntaxError)) console.error(e); if (!res.headersSent) send(res, e.code > 0 ? e.code : 400, { error: e.user ? e.message : 'Une erreur est survenue. Réessayez.' }); }));
server.listen(PORT, () => console.log(`Application prête : ${BASE}${MULTI ? ' (plateforme, console sur /console)' : ''}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { all().forEach(T => T.save()); saveP(); process.exit(0); });
