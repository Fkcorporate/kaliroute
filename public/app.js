/* Espace client : état, routage, écrans publics. Les écrans du gérant sont dans gerant.js. */
'use strict';
const C = Core, $ = (s, r = document) => r.querySelector(s), DEMO = $('meta[name=mode]').content === 'demo';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const by = (a, id) => (a || []).find(x => x.id === id);
const S = { st: null, view: 'accueil', arg: '', eur: false, s: {}, f: { cat: '', gear: '', seats: 0, max: 0, sort: 'price', free: true }, q: { options: [], prot: 'base' }, who: {}, adv: { pax: 4, bags: 2, road: 'route', budget: 0 }, l: {}, ph: [] };
const V = {}, MV = {}, A = {}, F = {};                                                  // écrans, actions, formulaires

/* ---------- Affichage : clair au départ, sombre au choix de la personne ---------- */
const phone = matchMedia('(max-width:720px)'), mob = () => phone.matches;
const night = { get on() { return document.documentElement.classList.contains('nuit'); }, set(v) { document.documentElement.classList.toggle('nuit', v); try { localStorage.setItem('mode', v ? 'nuit' : 'jour'); } catch (e) { } } };
try { if (localStorage.getItem('mode') === 'nuit') night.set(true); } catch (e) { }

/* ---------- Formats ---------- */
const money = n => S.eur && S.st.settings.modules.euro ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: Math.abs(n) < 6e4 ? 2 : 0 }).format(n / 655.957) : new Intl.NumberFormat('fr-FR').format(Math.round(n)) + ' F';
const dt = (s, o) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...o }).format(C.t(s));
const dShort = s => dt(s, { day: 'numeric', month: 'short' }), dLong = s => dt(s, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), dFull = s => s ? dt(s, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
const vname = v => esc(v.brand + ' ' + v.model), ag = id => esc((by(S.st.agencies, id) || {}).name);
const tag = b => { const late = b.status === 'ongoing' && b.to < S.st.now; return `<span class="tag t-${late ? 'late' : b.status}">${late ? 'En retard' : C.STATUS[b.status]}</span>`; };
const sel = (o, cur) => (Array.isArray(o) ? o : Object.entries(o)).map(([k, v]) => `<option value="${esc(k)}"${String(k) === String(cur ?? '') ? ' selected' : ''}>${esc(v)}</option>`).join('');
const fld = (l, name, val = '', type = 'text', x = '') => `<label>${l}<input id="i-${name}" name="${name}" type="${type}" value="${esc(val)}" ${x}></label>`;
const pickr = (l, name, opts, val, x = '') => `<label>${l}<select id="i-${name}" name="${name}" ${x}>${sel(opts, val)}</select></label>`;
const ck = (l, name, on, x = '', price = '') => `<label class="ck"><input id="i-${name}" name="${name}" type="checkbox"${on ? ' checked' : ''} ${x}>${l}${price ? `<b>${price}</b>` : ''}</label>`;
const agOpts = () => S.st.agencies.map(a => [a.id, a.name]);
const mod = k => S.st.settings.modules[k];
const cars = () => mod('cars'), staff = () => C.isStaff(S.st.me), owner = () => !!S.st.me && S.st.me.role === 'owner', admin = () => S.st.me && S.st.me.role === 'admin';
const safeImg = s => /^(data:image\/(jpeg|png|webp);base64,|\/files\/)/.test(s || '') ? esc(s.replace(/^\//, '')) : '';
const photos = a => (a || []).length ? `<div class="ph">${a.map(p => `<img src="${safeImg(p)}" alt="Photo jointe">`).join('')}</div>` : '';

/* ---------- Accès aux données : serveur, ou moteur local en démonstration ---------- */
const KEY = 'location-demo-4', OFFOK = ['out', 'in', 'sign', 'message', 'note', 'incident', 'fine', 'move', 'guests', 'stayIn', 'stayOut', 'clean'];
S.queue = []; S.bad = [];
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), x => x.toString(16).padStart(2, '0')).join('');
/* Petit stockage sur l'appareil : dernier état connu et saisies faites sans réseau. */
const Idb = {
  db: null, open() { return this.db = this.db || new Promise((ok, no) => { const r = indexedDB.open('location' + location.pathname, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  async set(k, v) { try { const d = await this.open(); await new Promise((ok, no) => { const x = d.transaction('kv', 'readwrite'); x.objectStore('kv').put(v, k); x.oncomplete = ok; x.onerror = () => no(x.error); }); return true; } catch (e) { return false; } },
  async get(k) { try { const d = await this.open(); return await new Promise((ok, no) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } catch (e) { return null; } }
};
const Local = {
  db: null, other: null, plat: null, me: 'awa',
  fresh() { this.db = C.seed(C.nowIn(), true); this.other = C.seed(C.nowIn(), false); Object.assign(this.other.settings, { company: 'Lagune Auto (exemple)', phone: '+225 05 00 00 05 59' }); for (const v of this.other.vehicles) { v.plate = v.plate.replace('EX-1', 'LG-1'); if (['picanto', 'hiace', 'master'].includes(v.id)) v.active = false; } this.plat = Plat.demo(C.nowIn()); },
  load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.db && d.day === C.nowIn().slice(0, 10)) Object.assign(this, { db: C.migrate(d.db), other: d.other, plat: d.plat, me: d.me }); } catch (e) { } if (!this.db) this.fresh(); },
  keep() { try { localStorage.setItem(KEY, JSON.stringify({ db: this.db, other: this.other, plat: this.plat, me: this.me, day: C.nowIn().slice(0, 10) })); } catch (e) { } },
  user() { return by(this.db.users, this.me) || null; },
  state() { C.remind(this.db, C.nowIn(), newId); return { ...C.view(this.db, this.user(), C.nowIn()), multi: true, requests: this.plat.requests, ...this.abo(), auto: { wa: false, sms: false } }; },
  row() { return this.plat.tenants.find(w => w.slug === 'moi'); },
  abo() { const w = this.row(), u = this.user(), n = C.nowIn(); if (!w) return { sub: { state: 'ok', plan: 'Aucune', limit: 0 } }; return { sub: Plat.sub(this.plat, w, n), news: Plat.newsOf(this.plat, n), ...(u && u.role === 'admin' ? { abo: { ...Plat.aboOf(this.plat, w, this.db, false), used: w.demo } } : {}) }; },
  get: slug => slug === 'moi' ? Local.db : slug === 'lagune' ? Local.other : null,
  run(action, p, at) {
    const now = C.nowIn(), N = ['moi', 'lagune'];
    if (['register', 'login', 'password', 'staff', 'resetPass', 'staffRemove', 'payOnline', 'secrets', 'fne', 'fneRefund', 'fneClear', 'subPay'].includes(action)) throw new Error('Cette fonction demande l’application installée sur un serveur.');
    if (action === 'logout') { this.me = null; this.keep(); return; }
    if (action === 'subClaim' || action === 'subHelp') { const w = this.row(); if (action === 'subHelp') w.noHelp = !p.on; else Plat.claim(this.plat, w, p, this.user().name, now, newId); this.keep(); return; }
    const save = { db: this.db, other: this.other, plat: this.plat }; Object.assign(this, structuredClone(save));
    try {
      const me = this.user(), r = action === 'netSearch' ? C.Reseau.search(N, this.get, 'moi', p.id, now) : action === 'netAsk' ? C.Reseau.ask(this.plat, N, this.get, 'moi', p.id, p.pick, now, newId()) : action === 'netReply' ? C.Reseau.reply(this.plat, this.get, 'lagune', p.id, p.ok, now, newId) : action === 'botTest' ? { text: C.talk(this.db, 'essai', p.text, now, newId, '') } : C.act(this.db, me, action, p, { now: at || now, id: newId, limit: 0 }); if (action === 'settings' && this.row()) Plat.fit(this.plat, this.row(), this.db);
      this.keep(); return r;
    } catch (e) { Object.assign(this, save); throw e; }
  }
};
async function load() {
  if (DEMO) { if (!Local.db) Local.load(); S.st = Local.state(); return; }
  S.queue = await Idb.get('queue') || []; S.bad = await Idb.get('bad') || [];
  try { const r = await fetch('api/state'); if (!r.ok) throw new Error('Serveur injoignable.'); S.st = await r.json(); S.off = false; if (staff() && !S.st.sup) Idb.set('state', S.st); }
  catch (e) { const c = await Idb.get('state'); if (!c) throw e; if (!S.off || !S.st) { S.st = c; S.off = true; for (const q of S.queue) try { applyOff(q); } catch (x) { } } }
}
/* Sans réseau, le personnel continue : les mêmes règles s'appliquent sur l'appareil, puis la saisie part au retour du réseau. */
function applyOff(q) { const c = structuredClone(S.st); const r = C.act(c, by(c.users, c.me.id) || c.me, q.action, q.p, { now: q.at, id: newId }); S.st = c; return r; }
async function park(action, p) {
  const q = { action, p, at: C.nowIn(S.st.settings.tz), key: newId() }, before = S.st, r = applyOff(q); S.queue.push(q); S.off = true;
  if (!DEMO && !await Idb.set('queue', S.queue)) { S.queue.pop(); S.st = before; throw new Error('Cet appareil refuse l’enregistrement hors connexion. Notez la saisie sur papier.'); } toast('Enregistré sur l’appareil, envoi au retour du réseau.'); S.quiet = true; return r;
}
let flushing = false;
async function flush() {
  if (flushing || !S.queue.length || S.cut) return; flushing = true;
  try { while (S.queue.length) { const q = S.queue[0]; try { if (DEMO) Local.run(q.action, q.p, q.at); else await call(q.action, q.p, q); } catch (e) { if (e.net || e.code === 401 || e.code === 429 || e.code >= 500) break; S.bad.push({ ...q, why: e.message }); } S.queue.shift(); if (!DEMO) { await Idb.set('queue', S.queue); await Idb.set('bad', S.bad); } } if (!S.queue.length) { S.off = false; await load(); toast(S.bad.length ? 'Envoi terminé, une saisie est à revoir.' : 'Tout est envoyé.', S.bad.length); render(); } } finally { flushing = false; }
}
async function call(action, p, q) {
  let r, j; busy(1); try { r = await fetch('api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, p, at: q && q.at, key: q && q.key }) }); j = await r.json(); } catch (e) { throw Object.assign(new Error('Connexion perdue. Vérifiez le réseau puis réessayez.'), { net: true }); } finally { busy(0); }
  if (!r.ok) throw Object.assign(new Error(j.error || 'Action impossible.'), { code: r.status }); S.st = j.state; S.off = false; return j.result;
}
async function api(action, p) {
  const can = staff() && OFFOK.includes(action);
  if (DEMO) { if (S.cut) { if (can) return park(action, p); throw new Error('Pas de réseau. Cette action attendra le retour de la connexion.'); } const r = Local.run(action, p); S.st = Local.state(); return r; }
  if (S.queue.length && can) return park(action, p);                             // garder l'ordre des saisies
  try { return await call(action, p); } catch (e) { if (e.net && can) return park(action, p); throw e; }
}
const toastEl = $('#toast'); let toastT; function toast(m, bad) { const e = toastEl; e.textContent = m; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => e.className = '', bad ? 6000 : 3200); const d = $('#dlg'); if (d.open) { if (e.parentNode !== d) d.append(e); } else if (e.parentNode !== document.body) document.body.append(e); }
async function run(action, p, msg) { try { const r = await api(action, p); if (msg) toast(msg); return r === undefined ? true : r; } catch (e) { toast(e.message, true); return null; } }

/* ---------- Navigation et affichage ---------- */
function go(view, arg = '') { S.view = view; S.arg = arg; const h = '#' + view + (arg ? '-' + arg : ''); const was = S.shown, d = depth(view) - depth((was || '').split('|')[0]); if (location.hash !== h) location.hash = h; turn(() => { render(); scrollTo(0, 0); if (d < 0 && was) star(document.querySelector(`#app [data-id="${CSS.escape(was.split('|')[1])}"] :is(.pc,.pic),#app .pic:has(+ * + .ft [data-id="${CSS.escape(was.split('|')[1])}"])`)); }, d > 0 ? 'av' : d < 0 ? 'ar' : ''); }
function fromHash() {
  const h = location.hash.slice(1); if (CONS) { S.view = 'console'; S.arg = h.replace(/^console-?/, '') || 'accueil'; return; } if (!h) { S.view = 'accueil'; return; }
  const m = /^(reserver|sejour|resa|offre|g|console)-(.+)$/.exec(h); if (m && m[1] === 'g') { S.view = 'g-' + m[2]; S.arg = ''; } else if (m) { S.view = m[1]; S.arg = m[2]; } else { S.view = h; S.arg = ''; }
}
function render() {
  if (CONS || S.view === 'console' && DEMO) return K.render(); if (!S.st) return; const act = document.activeElement, id = act && act.id, pos = id && 'selectionStart' in act ? (() => { try { return act.selectionStart; } catch (e) { return null; } })() : null, tb = $('.tabs'), sx = tb ? tb.scrollLeft : 0;
  if (S.view === 'resa') { const b = [...(S.st.bookings || []), ...(S.st.stays || [])].find(x => x.ref === S.arg); if (b && staff()) { S.view = b.homeId ? 'g-residences' : 'g-reservations'; setTimeout(() => openBooking(b.id)); } else S.view = 'locations'; }
  if (S.view === 'offre') { const k = S.arg; S.view = 'accueil'; S.arg = ''; setTimeout(() => openOffer(k)); }
  let v = V[S.view] ? S.view : 'accueil'; if (v.startsWith('g-') && !staff()) v = 'compte'; if (v === 'proprietaire' && !owner()) v = 'compte'; if (v === 'accueil' && !cars() && mod('homes')) v = 'residences'; S.view = v;
  const fresh = S.key !== v + S.arg; if (fresh) { S.key = v + S.arg; S.step = 1; } S.shown = v + '|' + S.arg; const m = mob(), old = $('#bas .go b'), was = old && old.textContent;
  document.body.classList.toggle('m', m); document.body.classList.toggle('h0', m && v === 'accueil'); document.body.classList.toggle('d', DEMO);
  let bar = m ? mNav() : ''; const page = (m && MV[v] || V[v])(); paint($('#app'), !m && v.startsWith('g-') ? `<div class="adm">${sideNav()}<div class="cont">${page}</div></div>` : page, fresh, n => { if (m) bar = mSteps(n) || bar; }); paint($('#top'), m ? mTop() : header()); paint($('#bas'), bar); paint($('#foot'), footer());
  const now = $('#bas .go b'); if (was && now && !fresh && was !== now.textContent) rollTo(now, was, now.textContent); document.title = S.st.settings.company;
  const nt = $('.tabs'); if (nt) { nt.scrollLeft = sx; const c = $('[aria-current]', nt); if (c && (c.offsetLeft + c.offsetWidth > nt.scrollLeft + nt.clientWidth || c.offsetLeft < nt.scrollLeft)) nt.scrollLeft = c.offsetLeft - 40; }
  if (id && !$('#dlg').open) { const e = document.getElementById(id); if (e) { e.focus({ preventScroll: true }); if (pos != null) try { e.setSelectionRange(pos, pos); } catch (x) { } } }
}
const TABS = [['g-jour', 'Aujourd’hui'], ['g-planning', 'Planning'], ['g-reservations', 'Réservations'], ['g-flotte', 'Flotte'], ['g-residences', 'Résidences'], ['g-registre', 'Registre'], ['g-clients', 'Clients'], ['g-chauffeurs', 'Chauffeurs'], ['g-gps', 'Suivi'], ['g-proprio', 'Propriétaires'], ['g-amendes', 'Amendes'], ['g-messages', 'Messages'], ['g-reseau', 'Secours'], ['g-tarifs', 'Tarifs'], ['g-finances', 'Finances'], ['g-abonnement', 'Abonnement'], ['g-reglages', 'Réglages']];
const tabs = () => TABS.filter(t => ({ 'g-planning': cars(), 'g-reservations': cars(), 'g-flotte': cars(), 'g-residences': mod('homes'), 'g-registre': mod('homes'), 'g-gps': cars() && (mod('gps') || mod('ghost')), 'g-chauffeurs': mod('chauffeur') && (cars() || mod('homes')), 'g-proprio': mod('owners'), 'g-amendes': cars() && mod('fines'), 'g-messages': mod('reminders') || mod('voice'), 'g-abonnement': !!S.st.abo, 'g-reseau': cars() && mod('network') && S.st.multi }[t[0]] ?? true) && (admin() || !['g-reglages', 'g-tarifs', 'g-finances', 'g-proprio', 'g-abonnement'].includes(t[0])));
function header() {
  if (S.view === 'vitrine') return header.demo();
  const me = S.st.me, cur = k => S.view === k ? ' aria-current="page"' : '', nb = (k, l) => `<button data-a="go" data-v="${k}"${cur(k)}>${l}</button>`;
  const al = staff() ? S.st.alerts.filter(a => a.lvl > 1).length : 0;
  return `<div class="bar"><button class="logo" data-a="go" data-v="accueil">${header.logo}${esc(S.st.settings.company)}</button>
<nav aria-label="Principal">${cars() ? nb('catalogue', 'Véhicules') : ''}${mod('homes') ? nb('residences', 'Résidences') : ''}${owner() ? nb('proprietaire', 'Mes biens') : me && !staff() ? nb('locations', 'Mes locations') : ''}${staff() ? `<button data-a="go" data-v="g-jour"${S.view.startsWith('g-') ? ' aria-current="page"' : ''}>Gérer${al ? ` (${al})` : ''}</button>` : ''}${nb('compte', me ? 'Mon compte' : 'Se connecter')}${mod('euro') ? `<button data-a="eur" aria-label="Changer de monnaie">${S.eur ? 'En FCFA' : 'En €'}</button>` : ''}</nav></div>
${header.demo()}
${S.off || S.queue.length || S.bad.length ? `<div class="offl"><span>${S.off ? 'Hors connexion. ' : ''}${S.queue.length ? `${S.queue.length} saisie${S.queue.length > 1 ? 's' : ''} en attente d’envoi. ` : ''}${S.bad.length ? `${S.bad.length} à revoir.` : ''}${S.off && !S.queue.length ? 'Départs, retours et amendes restent possibles.' : ''}</span>${S.bad.length ? '<button data-a="badM">Voir</button>' : ''}</div>` : ''}
${staff() && S.st.sub && S.st.sub.state !== 'ok' ? `<div class="offl">Abonnement ${S.st.sub.state === 'grace' ? 'échu le ' + dFull(S.st.sub.until) + '. Renouvelez-le pour éviter le blocage.' : 'expiré. Vos données restent lisibles, mais les nouvelles réservations sont bloquées.'}${S.st.abo ? '<button data-a="go" data-v="g-abonnement">Renouveler</button>' : ''}</div>` : ''}
${S.st.sup ? `<div class="offl"><span>Vous êtes dans l’espace d’un client, en assistance. Votre passage est noté dans son journal.</span></div>` : ''}${staff() && S.st.news ? `<div class="offl"><span>${esc(S.st.news)}</span></div>` : ''}
${S.view.startsWith('g-') ? `<div class="tabs">${tabs().map(t => nb(...t)).join('')}</div>` : ''}`;
}
header.logo = `<svg viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" fill="#5a1743"/><circle cx="256" cy="250" r="130" fill="#ff5a3c"/><path d="M0 330h512v182H0z" fill="#24092a"/><path d="M236 330h40l70 182H166z" fill="#ffb59c"/></svg>`;
header.demo = () => { const me = S.st && S.st.me, on = !["console", "vitrine"].includes(S.view); return `${DEMO ? `<div class="demo">Démonstration, données d’exemple. Voir en tant que <button data-a="as" data-id="awa" aria-pressed="${!!me && me.role === 'client' && on}">Client</button><button data-a="as" data-id="admin" aria-pressed="${!!staff() && on}">Gérant</button><button data-a="as" data-id="didier" aria-pressed="${owner() && on}">Propriétaire</button><button data-a="as" data-id="console" aria-pressed="${!on}">Ma console</button>${staff() && on ? `<button data-a="cut" aria-pressed="${!!S.cut}">${S.cut ? 'Rétablir le réseau' : 'Couper le réseau'}</button>` : ''}<button data-a="reset">Remettre à zéro</button></div>` : ''}`; };
header.mdemo = () => { const me = S.st && S.st.me, on = !["console", "vitrine"].includes(S.view); return DEMO ? `<div class="mdemo"><span class="seg">${[["awa", "Client", me && me.role === "client"], ["admin", "Gérant", staff()], ["didier", "Propriétaire", owner()]].map(([k, l, x]) => `<button data-a="as" data-id="${k}" aria-pressed="${!!x && on}">${l}</button>`).join("")}<button data-a="as" data-id="console" aria-pressed="${!on}">Console</button></span></div>` : ""; };
function footer() { const s = S.st.settings; return `<span><b>${esc(s.company)}</b><br>${esc(s.address)}${s.phone ? '<br>' + esc(s.phone) : ''}${s.rccm ? '<br>RCCM ' + esc(s.rccm) : ''}</span><span><button data-a="terms">Conditions de location</button></span>`; }
function openM(title, html, wide) { const d = $('#dlg'); d.innerHTML = `<div class="dh2"><h3>${title}</h3><button data-a="close">Fermer</button></div><div class="db">${html}</div>`; const on = d.open; d.style.width = wide ? 'min(980px,calc(100vw - 20px))' : ''; if (!toastEl.isConnected) d.append(toastEl); if (!on) d.showModal(); else if (!calm.matches) $('.db', d).animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' }); d.scrollTop = 0; }
const closeM = () => { const d = $('#dlg'); if (d.open) d.close(); S.ph = []; };
function ask(title, text, yes, fn) { S.yes = fn; openM(title, `<p>${text}</p><div class="row"><button data-a="yes">${yes}</button><button class="sec" data-a="close">Revenir</button></div>`); }

/* ---------- Recherche ---------- */
function initSearch() { const n = S.st.now, d = C.t(n), a = C.iso(d + C.D).slice(0, 10), b = C.iso(d + 4 * C.D).slice(0, 10); S.s = { fromAg: S.st.agencies[0].id, toAg: S.st.agencies[0].id, from: a + 'T09:00', to: b + 'T09:00', ...S.s }; }
const okDates = () => C.isDT(S.s.from) && C.isDT(S.s.to) && S.s.from < S.s.to && S.s.from > S.st.now.slice(0, 10);
const free = v => !okDates() || !C.clash(S.st.busy[v.id] || [], S.s.from, S.s.to);
const Q = (v, x) => ({ vehicleId: v.id, ...S.s, ...S.q, ...x });
const buyer = () => staff() ? by(S.st.users, S.cli) : S.st.me;
const price = (v, x) => { try { return C.quote({ ...S.st, promos: S.promoOk ? [S.promoOk] : [], bookings: [] }, Q(v, x), S.st.now, buyer()); } catch (e) { return null; } };
const finder = btn => `${pickr('Départ', 'fromAg', agOpts(), S.s.fromAg, 'data-r="s.fromAg"')}${mod('oneway') ? pickr('Retour', 'toAg', agOpts(), S.s.toAg, 'data-r="s.toAg"') : ''}${fld('Du', 'from', S.s.from, 'datetime-local', 'data-r="s.from"')}${fld('Au', 'to', S.s.to, 'datetime-local', 'data-r="s.to"')}${btn || ''}`;

V.accueil = () => {
  const cats = Object.entries(C.CATS).map(([k, l]) => { const vs = S.st.vehicles.filter(v => v.cat === k && v.active); return vs.length ? { k, l, v: vs[0], min: Math.min(...vs.map(v => v.price)), n: vs.length } : null; }).filter(Boolean), a = S.adv;
  const res = mod('advisor') ? C.advise({ ...S.st, bookings: [], maint: [], vehicles: S.st.vehicles.filter(free) }, { pax: +a.pax, bags: +a.bags, road: a.road, budget: +a.budget }, S.st.now) : [];
  return `<section class="hero">${Dessin.scene()}<div class="in"><h1>Votre voiture vous attend à Abidjan</h1><p>Prix complet affiché dès la recherche, contrat signé sur votre téléphone, remise des clés en agence, à l’aéroport ou chez vous.</p></div></section>
<div class="find">${finder('<button data-a="go" data-v="catalogue">Voir les véhicules</button>')}</div>
${mod('voice') ? sayBox() : ''}${mod('homes') ? homeBand() : ''}
<section class="band"><h2>Du centre-ville à la piste</h2><div class="cats">${cats.map(c => `<button data-a="cat" data-k="${c.k}">${Dessin.car({ ...c.v, photo: '' })}<b>${c.l}</b><span class="sm">dès ${money(c.min)} par jour</span></button>`).join('')}</div></section>
${mod('advisor') ? `<section class="band plumb"><div class="adv"><div class="g"><h2>Quel véhicule pour votre trajet ?</h2><p class="mute">Décrivez le voyage, les trois meilleurs choix libres à vos dates apparaissent.</p><div class="g2">${pickr('Voyageurs', 'pax', [1, 2, 3, 4, 5, 7, 10, 14].map(n => [n, n]), a.pax, 'data-r="adv.pax"')}${pickr('Bagages', 'bags', [0, 1, 2, 3, 4, 6, 10].map(n => [n, n]), a.bags, 'data-r="adv.bags"')}${pickr('Route', 'road', { ville: 'Surtout en ville', route: 'Longue distance', piste: 'Piste ou chantier' }, a.road, 'data-r="adv.road"')}${pickr('Budget par jour', 'budget', [[0, 'Sans limite'], ...[25000, 40000, 60000, 80000, 100000].map(n => [n, money(n)])], a.budget, 'data-r="adv.budget"')}</div></div>
<div>${res.map(r => { const v = by(S.st.vehicles, r.id); return `<div class="pick">${Dessin.car(v)}<div><b>${vname(v)}</b><br><span class="mute sm">${esc(r.why.join(', ') || 'convient à votre groupe')}</span></div><button data-a="see" data-id="${v.id}">${money(v.price)} / jour</button></div>`; }).join('') || '<p>Aucun véhicule libre pour ce groupe à ces dates.</p>'}</div></div></section>` : ''}
<section class="band"><h2>Nos agences</h2><div class="ag">${S.st.agencies.map(x => `<div><h3>${esc(x.name)}</h3><p class="mute">${esc(x.address)}<br>${esc(x.hours)}${x.phone ? '<br>' + esc(x.phone) : ''}</p></div>`).join('')}</div></section>`;
};

const spec = v => `${v.seats} places, ${v.gear === 'auto' ? 'automatique' : 'manuelle'}, ${esc(v.fuel.toLowerCase())}`;
const stars = v => { const r = S.st.reviews.filter(x => x.vehicleId === v.id); return r.length ? `${(r.reduce((a, x) => a + x.note, 0) / r.length).toFixed(1).replace('.', ',')} sur 5 (${r.length} avis)` : ''; };
V.catalogue = () => {
  const f = S.f, me = S.st.me, isFav = v => me && (me.fav || []).includes(v.id);
  let vs = S.st.vehicles.filter(v => v.active && (!f.cat || v.cat === f.cat) && (!f.gear || v.gear === f.gear) && v.seats >= f.seats && (!+f.max || v.price <= f.max) && (!f.fav || isFav(v)) && (!f.free || free(v)));
  vs.sort((a, b) => f.sort === 'price' ? a.price - b.price : f.sort === '-price' ? b.price - a.price : b.seats - a.seats);
  return `<section class="band" style="padding-bottom:0"><h1 style="font-size:clamp(28px,4vw,40px)">${vs.length} véhicule${vs.length > 1 ? 's' : ''} ${f.free && okDates() ? `libre${vs.length > 1 ? 's' : ''} du ${dShort(S.s.from)} au ${dShort(S.s.to)}` : 'au catalogue'}</h1><div class="g2" style="margin-top:18px">${finder()}</div>${okDates() ? '' : '<p class="note bad" style="margin-top:12px">Choisissez un retour après le départ, à partir d’aujourd’hui.</p>'}</section>
<section class="band"><div class="lay"><div class="g" style="align-content:start">${pickr('Catégorie', 'fcat', { '': 'Toutes', ...C.CATS }, f.cat, 'data-r="f.cat"')}${pickr('Boîte', 'fgear', { '': 'Toutes', auto: 'Automatique', manuelle: 'Manuelle' }, f.gear, 'data-r="f.gear"')}${pickr('Places', 'fseats', [[0, 'Peu importe'], [5, '5 et plus'], [7, '7 et plus'], [12, '12 et plus']], f.seats, 'data-r="f.seats"')}${pickr('Prix par jour', 'fmax', [[0, 'Sans limite'], ...[30000, 50000, 80000].map(n => [n, 'Jusqu’à ' + money(n)])], f.max, 'data-r="f.max"')}${pickr('Trier', 'fsort', { price: 'Prix croissant', '-price': 'Prix décroissant', seats: 'Plus de places' }, f.sort, 'data-r="f.sort"')}${ck('Libres à mes dates', 'ffree', f.free, 'data-r="f.free"')}${me ? ck('Mes favoris', 'ffav', f.fav, 'data-r="f.fav"') : ''}</div>
<div class="cards">${vs.map(v => { const q = okDates() && price(v, { options: [], prot: 'base', driver: false, promo: '', usePoints: false, outside: false, delivery: false }), ok = free(v); return `<article class="car${ok ? '' : ' off'}">${me && !staff() ? `<button class="fav" data-a="fav" data-id="${v.id}" aria-pressed="${!!isFav(v)}" aria-label="Favori"><svg width="24" height="24" viewBox="0 0 24 24" fill="${isFav(v) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M12 20S3 14.500 3 8.500A4.700 4.700 0 0 1 12 6a4.700 4.700 0 0 1 9 2.500C21 14.500 12 20 12 20z"/></svg></button>` : ''}<div class="pic">${Dessin.car(v)}</div><div class="tx"><h3>${vname(v)}</h3><span class="mute sm">${spec(v)}</span><span class="sm">${v.driverOnly ? 'Avec chauffeur uniquement' : esc(v.features.slice(0, 2).join(', '))}</span>${stars(v) ? `<span class="sm">${stars(v)}</span>` : ''}</div><div class="ft"><div><big class="num">${money(v.price)}</big><span class="sm mute">par jour${q ? `, ${money(q.total)} au total` : ''}</span></div><button data-a="see" data-id="${v.id}">${ok ? 'Choisir' : 'Dates'}</button></div></article>`; }).join('') || '<p class="mute">Aucun véhicule ne correspond. Changez les dates ou retirez un filtre.</p>'}</div></div></section>`;
};

/* ---------- Réservation ---------- */
const calNav = m => { const p = S.calM ? '<button type="button" class="lnk" data-a="cal" data-n="-1">Précédent</button>' : '', n = '<button type="button" class="lnk" data-a="cal" data-n="1">Suivant</button>'; return mob() ? `<span class="row">${p}${n}</span>` : m ? n : p; };
const calAt = d => (+d.slice(0, 4) - +S.st.now.slice(0, 4)) * 12 + (+d.slice(5, 7) - +S.st.now.slice(5, 7));
function calendar(v) {
  const start = S.st.now.slice(0, 8) + '01', out = [], B = S.st.busy[v.id] || [], f = S.s.from.slice(0, 10), to = S.s.to.slice(0, 10);
  for (let m = 0; m < (mob() ? 1 : 2); m++) {
    const d0 = new Date(C.t(start)); d0.setUTCMonth(d0.getUTCMonth() + m + (S.calM || 0)); const y = d0.getUTCFullYear(), mo = d0.getUTCMonth(), len = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), pad = (d0.getUTCDay() + 6) % 7; let h = 'LMMJVSD'.split('').map(x => `<span class="mute">${x}</span>`).join('') + '<span></span>'.repeat(pad);
    for (let i = 1; i <= len; i++) { const d = `${y}-${String(mo + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`, x = d < S.st.now.slice(0, 10) || C.clash(B, d + 'T10:00', d + 'T17:00'); h += `<button type="button" data-a="day" data-d="${d}" class="${x ? 'x' : ''} ${d === f || d === to ? 'ed' : d > f && d < to ? 'in' : ''}" ${x ? 'disabled' : ''} aria-label="${dFull(d)}${x ? ', indisponible' : ''}">${i}</button>`; }
    out.push(`<div><div class="row sp" style="margin-bottom:6px"><b>${dt(C.iso(+d0), { month: 'long', year: 'numeric' })}</b>${calNav(m)}</div><div class="cal">${h}</div></div>`);
  } return `<div class="cals">${out.join('')}</div>`;
}
V.reserver = () => {
  const v = by(S.st.vehicles, S.arg); if (!v) return V.catalogue(); const q = S.q, s = S.st.settings, qr = okDates() ? price(v) : null, ok = okDates() && free(v), me = S.st.me, n = qr ? qr.days : 1, w = S.who, rv = S.st.reviews.filter(r => r.vehicleId === v.id);
  if (me && !staff() && !w.name) Object.assign(w, { name: me.name, phone: me.phone, birth: me.birth || '', email: me.email || '' });
  const drv = v.driverOnly || (mod('chauffeur') && q.driver);
  return `<section class="band"><button class="lnk" data-a="go" data-v="catalogue">Tous les véhicules</button><div class="book" style="margin-top:8px"><form data-form="book" novalidate><h1 style="font-size:clamp(28px,4vw,42px)">${vname(v)}</h1><p class="mute">${v.year}, ${spec(v)}, ${v.bags} bagages${stars(v) ? ', ' + stars(v) : ''}</p><div data-s="1" class="pic" style="max-width:560px;margin:14px 0 6px">${Dessin.car(v)}</div><p data-s="1" class="desc" style="margin-bottom:28px">${esc(v.features.join(', '))}. ${v.kmDay} km par jour inclus, puis ${money(v.kmPrice)} le km. Conducteur de ${v.minAge} ans minimum.</p>
${staff() ? `<fieldset data-s="1"><legend>Client</legend>${pickr('Réserver pour', 'cli', [['', 'Choisir un client'], ...S.st.users.filter(u => u.role === 'client').map(u => [u.id, u.name + ', ' + u.phone])], S.cli, 'data-r="cli"')}<div><button type="button" class="sec" data-a="newClient">Nouveau client</button></div></fieldset>` : ''}
<fieldset data-s="1"><legend>Dates et lieux</legend>${calendar(v)}${mob() ? `<details class="more"${S.more ? ' open' : ''}><summary>${ag(S.s.fromAg)}, départ ${S.s.from.slice(11)}, retour ${S.s.to.slice(11)}<b>Changer</b></summary>` : ''}<div class="g2">${finder()}</div>${mob() ? '</details>' : ''}${ok ? '' : `<p class="note bad">${okDates() ? 'Ce véhicule est déjà pris sur une partie de ces dates. Les jours barrés sont indisponibles.' : 'Choisissez un retour après le départ, à partir d’aujourd’hui.'}</p>`}${mod('delivery') ? ck('Livrer le véhicule à une adresse', 'deliv', q.delivery, 'data-r="q.delivery"', money(s.deliveryFee)) + (q.delivery ? fld('Adresse de livraison', 'addr', q.address, 'text', 'data-i="q.address"') : '') : ''}${ck('Je sors de la ville', 'outside', q.outside, 'data-r="q.outside"', money(s.outsideDay) + ' / jour')}</fieldset>
${mod('chauffeur') ? `<fieldset data-s="2"><legend>Conduite</legend>${v.driverOnly ? '<p class="note ok">Ce véhicule se loue avec chauffeur, sans permis ni caution à fournir.</p>' : `<div class="opt"><label><input type="radio" name="drv" id="drv0" data-r="q.driver" value=""${drv ? '' : ' checked'}><b>Je conduis</b><span class="mute sm">Permis vérifié au départ</span></label><label><input type="radio" name="drv" id="drv1" data-r="q.driver" value="1"${drv ? ' checked' : ''}><b>Avec chauffeur</b><span class="mute sm">${money(s.driverDay)} par jour, sans caution</span></label></div>`}</fieldset>` : ''}
${mod('protections') ? `<fieldset data-s="2"><legend>Protection</legend><div class="opt">${Object.entries(C.PROT).map(([k, p]) => `<label><input type="radio" name="prot" id="prot-${k}" data-r="q.prot" value="${k}"${q.prot === k ? ' checked' : ''}><b>${p.name}</b><span class="mute sm">${p.text}</span><span>${k === 'base' ? 'Incluse' : money(Math.round(v.price * s.prot[k] / 100)) + ' / jour'}</span></label>`).join('')}</div></fieldset>` : ''}
${S.st.options.length ? `<fieldset data-s="2" style="gap:0"><legend>Options</legend>${S.st.options.map(o => ck(esc(o.name), 'o-' + o.id, q.options.includes(o.id), `data-a="opt" data-id="${esc(o.id)}"`, money(o.price) + (o.per === 'day' ? ' / jour' : ''))).join('')}</fieldset>` : ''}
<fieldset data-s="3"><legend>${drv ? 'Passager principal' : 'Conducteur'}</legend><div class="g2">${fld('Nom complet', 'wname', w.name, 'text', 'data-i="who.name" autocomplete="name"')}${fld('Téléphone', 'wphone', w.phone, 'tel', 'data-i="who.phone" autocomplete="tel"')}${drv ? '' : fld('Date de naissance', 'wbirth', w.birth, 'date', 'data-i="who.birth"')}${fld('Numéro de vol (facultatif)', 'wflight', w.flight, 'text', 'data-i="who.flight"')}${mod('fne') ? fld('Entreprise à facturer (facultatif)', 'worg', w.org, 'text', 'data-i="who.org"') + fld('Compte contribuable (facultatif)', 'wncc', w.ncc, 'text', 'data-i="who.ncc" placeholder="1234567A"') : ''}${q.options.includes('cond2') ? fld('Second conducteur', 'wsecond', w.second, 'text', 'data-i="who.second"') : ''}</div></fieldset>
<div data-s="3">${staff() ? '' : ck('J’accepte les conditions de location', 'terms', S.terms, 'data-i="terms"') + '<button type="button" class="lnk" data-a="terms">Lire les conditions</button>'}</div></form>
<aside class="sum" data-s="3"><h3>Votre location</h3><p class="sm mute">${okDates() ? `${dLong(S.s.from)}, ${ag(S.s.fromAg)}<br>${dLong(S.s.to)}, ${ag(mod('oneway') ? S.s.toAg : S.s.fromAg)}` : ''}</p>${qr ? qr.lines.map(l => `<div class="ln"><span>${esc(l.label)}</span><span>${money(l.amount)}</span></div>`).join('') : ''}
${mod('promos') ? `<div class="row end" style="flex-wrap:nowrap">${fld('Code promo', 'promo', S.code, 'text', 'data-i="code" autocomplete="off"')}<button type="button" class="sec" data-a="promo">Appliquer</button></div>${S.codeMsg ? `<p class="note ${S.codeMsg.bad ? 'bad' : 'ok'}">${esc(S.codeMsg.t)}</p>` : ''}` : ''}${mod('loyalty') && me && !staff() && me.points > 0 ? ck(`Utiliser mes ${me.points} points`, 'pts', q.usePoints, 'data-r="q.usePoints"') : ''}
${qr ? `<div class="ln tot"><span>Total</span><span>${money(qr.total)}</span></div><p class="sm mute">Taxes incluses (${money(qr.tax)}). ${qr.km} km compris. ${qr.deposit ? 'Caution de ' + money(qr.deposit) + (qr.trust ? `, réduite de ${qr.trust.pct} % grâce à ${qr.trust.n} retour${qr.trust.n > 1 ? 's' : ''} sans problème,` : '') + ' rendue au retour.' : 'Aucune caution.'} Acompte de ${money(qr.down)} pour confirmer.</p>` : ''}<button data-a="book" ${ok ? '' : 'disabled'}>${me ? 'Réserver' : 'Se connecter et réserver'}</button><p class="sm mute">Annulation gratuite jusqu’à ${s.cancelFull} h avant le départ.</p></aside></div>
${rv.length ? `<h2 style="margin-top:36px">Avis des clients</h2>${rv.map(r => `<div class="li"><div><b>${r.note} sur 5, ${esc(r.name)}</b><br>${esc(r.text)}</div><small class="mute">${dFull(r.at)}</small></div>`).join('')}` : ''}</section>`;
};

/* ---------- Mes locations ---------- */
function qrSvg(ref) { const q = qrcode(0, 'M'); q.addData(DEMO ? ref : location.origin + location.pathname + '#resa-' + ref); q.make(); return `<div class="qr">${q.createSvgTag({ scalable: true, margin: 0 })}</div>`; }
const wa = text => { const n = S.st.settings.whatsapp.replace(/\D/g, ''); return n ? `<a class="btn" style="background:#0b6e63" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(text)}">WhatsApp</a>` : ''; };
const msgBox = b => mod('messages') ? `<div class="sec2"><h3>Messages</h3>${b.messages.length ? `<div class="msgs">${b.messages.map(m => `<div class="msg${(m.role === 'staff') === !!staff() ? ' me' : ''}"><small>${esc(m.by)}, ${dLong(m.at)}</small>${esc(m.text)}</div>`).join('')}</div>` : ''}<form data-form="message" data-id="${b.id}" class="row" style="flex-wrap:nowrap"><input name="text" id="msg-${b.id}" aria-label="Votre message" placeholder="Écrire un message" autocomplete="off"><button>Envoyer</button></form></div>` : '';
function trip(b) {
  if (b.homeId) return stayTrip(b); const v = by(S.st.vehicles, b.vehicleId) || { brand: 'Véhicule', model: '', body: 'sedan', color: '#ccc' }, bal = C.balance(b), live = C.LIVE.includes(b.status), wait = b.payments.some(p => ['declared', 'online'].includes(p.status)); return `<article class="trip"><div class="draw">${Dessin.car(v)}</div><div class="g" style="align-content:start"><div class="row"><h3>${vname(v)}</h3>${tag(b)}</div><p>${dLong(b.from)}, ${ag(b.fromAg)}<br>${dLong(b.to)}, ${ag(b.toAg)}</p>
${b.status === 'pending' ? `<p class="note">${wait ? 'Paiement en cours de vérification par l’agence.' : `Réglez l’acompte de ${money(b.quote.down)} pour confirmer. Le véhicule vous est réservé pendant ${S.st.settings.holdH} h.`}</p>` : ''}${b.ext && b.ext.status === 'asked' ? `<p class="note">Prolongation jusqu’au ${dLong(b.ext.to)} en attente de l’agence.</p>` : b.ext && b.ext.status === 'no' ? '<p class="note bad">La prolongation a été refusée par l’agence.</p>' : ''}${b.rescue ? `<p class="note ok">Véhicule de secours : ${esc(b.rescue.label)}, ${esc(b.rescue.plate)}, chez ${esc(b.rescue.company)}, ${esc(b.rescue.place)}${b.rescue.phone ? ', ' + esc(b.rescue.phone) : ''}.</p>` : ''}${b.driverInfo ? `<p>Chauffeur : ${esc(b.driverInfo.name)}, ${esc(b.driverInfo.phone)}</p>` : ''}${live && b.plate ? `<p class="sm mute">Immatriculation ${esc(b.plate)}</p>` : ''}
<div class="row">${bal > 0 && b.status !== 'expired' && !wait ? `<button data-a="payM" data-id="${b.id}">Payer</button>` : ''}${['pending', 'confirmed'].includes(b.status) && !b.sign ? `<button class="sec" data-a="signM" data-id="${b.id}">Signer le contrat</button>` : ''}<button class="sec" data-a="contract" data-id="${b.id}">Contrat et facture</button>${mod('extend') && ['confirmed', 'ongoing'].includes(b.status) ? `<button class="sec" data-a="extM" data-id="${b.id}">Prolonger</button>` : ''}${mod('incidents') && b.status === 'ongoing' ? `<button class="sec" data-a="incM" data-id="${b.id}">Signaler un incident</button>` : ''}${mod('reviews') && b.status === 'done' && !b.reviewed ? `<button class="sec" data-a="revM" data-id="${b.id}">Donner un avis</button>` : ''}${['pending', 'confirmed'].includes(b.status) ? `<button class="lnk" data-a="cancelM" data-id="${b.id}">Annuler</button>` : ''}${live ? wa('Bonjour, au sujet de la réservation ' + b.ref) : ''}</div>${live ? msgBox(b) : ''}</div>
<div class="g" style="align-content:start"><div><span class="mute sm">Référence</span><br><b>${b.ref}</b></div><div><span class="mute sm">${bal > 0 ? 'Reste à payer' : bal < 0 ? 'À vous rembourser' : 'Montant réglé'}</span><br><b class="num" style="font-size:20px">${money(bal ? Math.abs(bal) : C.paid(b))}</b></div>${live ? qrSvg(b.ref) + '<small class="mute">À présenter en agence</small>' : ''}</div></article>`;
}
V.locations = () => {
  if (!S.st.me) return V.compte(); const bs = [...(S.st.bookings || []), ...(S.st.stays || [])].sort((a, b) => (C.LIVE.includes(b.status) - C.LIVE.includes(a.status)) || (a.from < b.from ? 1 : -1));
  return `<section class="band"><h1 style="font-size:clamp(28px,4vw,42px)">Mes locations</h1>${mod('loyalty') ? `<p class="mute" style="margin:6px 0 20px">${S.st.me.points} points de fidélité, soit ${money(S.st.me.points * S.st.settings.pointValue)} à déduire.</p>` : ''}${mod('trust') ? trustBar(S.st.me.trust) : ''}
${bs.map(trip).join('') || '<p>Vous n’avez pas encore de location.</p><p style="margin-top:14px"><button data-a="go" data-v="catalogue">Voir les véhicules</button></p>'}</section>`;
};

/* ---------- Compte ---------- */
const prefs = () => `<section class="band prefs"><div class="row sp"><b>Affichage</b><span class="seg"><button data-a="mode" data-n="" aria-pressed="${!night.on}">Clair</button><button data-a="mode" data-n="1" aria-pressed="${night.on}">Sombre</button></span></div>${mod('euro') ? `<div class="row sp"><b>Monnaie</b><span class="seg"><button data-a="cur" data-n="" aria-pressed="${!S.eur}">FCFA</button><button data-a="cur" data-n="1" aria-pressed="${!!S.eur}">Euro</button></span></div>` : ''}</section>`;
A.mode = d => { night.set(!!d.n); render(); }; A.cur = d => { S.eur = !!d.n; render(); };
V.compte = () => {
  const me = S.st.me;
  if (!me) return prefs() + `<section class="band"><h1 style="font-size:clamp(28px,4vw,42px)">Votre compte</h1>${DEMO ? '<p style="margin-top:14px">Dans la démonstration, choisissez Client ou Gérant dans la barre du haut.</p>' : `<div class="two"><form data-form="login" class="g"><h2>Se connecter</h2>${fld('E-mail', 'email', '', 'email', 'required autocomplete="username"')}${fld('Mot de passe', 'pass', '', 'password', 'required autocomplete="current-password"')}<div><button>Se connecter</button></div></form><form data-form="register" class="g"><h2>Créer un compte</h2><label>Nom complet<input name="name" required autocomplete="name"></label><label>Téléphone<input name="phone" type="tel" required autocomplete="tel"></label><label>E-mail<input name="email" type="email" required autocomplete="email"></label><label>Mot de passe (8 caractères au moins)<input name="pass" type="password" minlength="8" required autocomplete="new-password"></label><div><button>Créer mon compte</button></div></form></div>`}</section>`;
  const l = me.lic || {}, L = { sent: ['Vérification en cours', 'pending'], ok: ['Permis vérifié', 'ok'], refused: ['Permis refusé, envoyez-en un autre', 'late'] }[l.status];
  return `<section class="band"><div class="row sp"><h1 style="font-size:clamp(28px,4vw,42px)">${esc(me.name)}</h1><button class="sec" data-a="logout">Se déconnecter</button></div><div class="two"><form data-form="profile" class="g" style="align-content:start"><h2>Coordonnées</h2>${fld('Nom complet', 'name', me.name, 'text', 'required')}${fld('Téléphone', 'phone', me.phone, 'tel')}${fld('Date de naissance', 'birth', me.birth, 'date')}<div><button>Enregistrer</button></div></form>
${me.role === 'client' ? `<form data-form="licence" class="g" style="align-content:start"><div class="row"><h2>Permis de conduire</h2>${L ? `<span class="tag t-${L[1]}">${L[0]}</span>` : ''}</div>${fld('Numéro', 'num', l.num, 'text', 'required')}${fld('Expire le', 'exp', l.exp, 'date', 'required')}<label>Photo du permis<input type="file" name="photo" id="i-licphoto" accept="image/*"></label>${photos(l.photo ? [l.photo] : [])}<div><button>Envoyer pour vérification</button></div></form>` : ''}
${DEMO ? '' : `<form data-form="password" class="g" style="align-content:start"><h2>Mot de passe</h2>${fld('Actuel', 'old', '', 'password', 'required autocomplete="current-password"')}<label>Nouveau<input type="password" name="pass" minlength="8" required autocomplete="new-password"></label><div><button>Changer</button></div></form>`}</div></section>${prefs()}`;
};

/* ---------- Contrat, facture ---------- */
function contract(b) {
  if (b.homeId) return stayContract(b);
  const s = S.st.settings, v = by(S.st.vehicles, b.vehicleId) || { brand: '', model: '' }, row = (a, c) => `<tr><td>${a}</td><td class="r">${c}</td></tr>`, plate = v.plate || b.plate;
  openM('Contrat ' + b.ref, `<div class="paper"><div class="row sp"><div><h2>${esc(s.company)}</h2><p class="mute">${esc(s.address)}${s.rccm ? '<br>RCCM ' + esc(s.rccm) : ''}${s.phone ? '<br>' + esc(s.phone) : ''}</p></div><div class="r"><b>Contrat de location et facture</b><br>${b.ref}<br>${dFull(b.at)}</div></div>
<p><b>Client.</b> ${esc(b.who.name)}, ${esc(b.who.phone)}${b.who.second ? '. Second conducteur : ' + esc(b.who.second) : ''}</p><p><b>Véhicule.</b> ${vname(v)}${plate ? ', ' + esc(plate) : ''}</p><p><b>Période.</b> Du ${dLong(b.from)} (${ag(b.fromAg)}) au ${dLong(b.to)} (${ag(b.toAg)}). ${b.km} km compris, puis ${money(v.kmPrice || 0)} le km.</p>
<table><tbody>${b.quote.lines.map(l => row(esc(l.label), money(l.amount))).join('')}${b.extras.map(l => row(esc(l.label), money(l.amount))).join('')}<tr><th>Total, taxes incluses</th><th class="r">${money(C.due(b))}</th></tr>${b.status === 'cancelled' ? row('Annulée, frais retenus', money(b.fee || 0)) : ''}${b.payments.filter(p => p.status === 'ok').map(p => row(`${p.kind === 'refund' ? 'Remboursement' : 'Réglé'} le ${dFull(p.at)}, ${p.ref === 'Retenue sur caution' ? 'retenue sur caution' : C.PAY[p.method]}`, money(p.kind === 'refund' ? -p.amount : p.amount))).join('')}<tr><th>${C.balance(b) < 0 ? 'À rembourser' : 'Reste à payer'}</th><th class="r">${money(Math.abs(C.balance(b)))}</th></tr></tbody></table>
<p>${b.dep.amount ? `Caution : ${money(b.dep.amount)}${b.dep.status === 'released' ? `, rendue${b.dep.kept ? ' après retenue de ' + money(b.dep.kept) : ''}` : ''}.` : 'Aucune caution demandée.'}${b.out ? ` Départ : ${b.out.km} km, carburant ${b.out.fuel}/8${b.out.marks.length ? ', marques relevées : ' + esc(b.out.marks.join(', ')) : ''}.` : ''}${b.in ? ` Retour : ${b.in.km} km, carburant ${b.in.fuel}/8.` : ''}</p><p class="sm">${esc(s.terms)}</p>${b.sign ? `<div><b>Signature du client, ${dLong(b.signAt)}</b><br><img src="${safeImg(b.sign)}" alt="Signature" style="height:80px"></div>` : '<p class="mute">Contrat non signé.</p>'}${b.fne ? `<div class="row" style="border-top:1px solid #ccc;padding-top:14px">${b.fne.token ? qrText(b.fne.token) : ''}<div><b>Facture normalisée ${esc(b.fne.ref)}</b><br>Certifiée le ${dLong(b.fne.at)}${b.fne.ncc ? '<br>NCC ' + esc(b.fne.ncc) : ''}${b.fneStale ? '<br>Montant modifié depuis : un avoir est à émettre.' : ''}</div></div>` : ''}</div><div class="nop">${DEMO ? '<p class="mute sm">L’impression et l’enregistrement en PDF sont actifs dans l’application installée.</p>' : '<button data-a="print">Imprimer ou enregistrer en PDF</button>'}</div>`, true);
}

/* ---------- Actions ---------- */
const B = id => by(S.st.bookings, id) || by(S.st.stays, id);
const label = b => b.homeId ? esc((b.home || by(S.st.homes, b.homeId) || {}).name) : vname(by(S.st.vehicles, b.vehicleId) || { brand: 'Véhicule', model: '' });
Object.assign(A, {
  go: d => { closeM(); go(d.v, d.arg || ''); }, close: closeM, yes: () => S.yes && S.yes(), eur: () => { S.eur = !S.eur; render(); }, print: () => print(),
  as: d => { if (d.id === 'console') { K.as = 'titulaire'; return go('console', 'accueil'); } Local.me = d.id; Local.keep(); S.who = {}; S.st = Local.state(); S.cut = S.off = false; go({ admin: 'g-jour', didier: 'proprietaire' }[d.id] || 'accueil'); },
  reset: () => ask('Remettre à zéro', 'Toutes vos modifications dans la démonstration seront effacées.', 'Remettre à zéro', () => { Local.fresh(); Local.keep(); S.st = Local.state(); closeM(); render(); }),
  logout: async () => { await run('logout'); if (!DEMO) { await Idb.set('state', null); } S.who = {}; go('accueil'); },
  terms: () => openM('Conditions de location', `<p style="white-space:pre-line">${esc(S.st.settings.terms)}</p>`),
  cat: d => { S.f.cat = d.k; go('catalogue'); }, see: (d, el) => { star(el && ((el.closest('article') || el).querySelector('.pc,.pic'))); S.codeMsg = null; S.calM = Math.max(0, calAt(S.s.from)); closeM(); go('reserver', d.id); }, fav: async d => { await run('fav', { id: d.id }); render(); },
  cal: d => { S.calM = Math.max(0, (S.calM || 0) + +d.n); render(); },
  day: d => { const hf = S.s.from.slice(10) || 'T09:00', ht = S.s.to.slice(10) || 'T09:00', f = S.s.from.slice(0, 10); if (S.picking && d.d > f) { S.s.to = d.d + ht; S.picking = false; } else { S.s.from = d.d + hf; S.s.to = C.iso(C.t(d.d) + C.D).slice(0, 10) + ht; S.picking = true; } if (S.s.from < S.st.now && S.s.from.slice(0, 10) === S.st.now.slice(0, 10)) S.s.from = C.iso(Math.ceil((C.t(S.st.now) + C.H) / C.H) * C.H); render(); },
  opt: d => { const o = S.q.options, i = o.indexOf(d.id); i < 0 ? o.push(d.id) : o.splice(i, 1); render(); },
  promo: async () => {
    const code = (S.code || '').trim().toUpperCase(), v = by(S.st.vehicles, S.arg); S.q.promo = ''; S.codeMsg = null; if (!code) return render();
    try { const r = await api('promo', { q: Q(v, { promo: code }) }); if (r.error) S.codeMsg = { bad: true, t: r.error }; else { S.q.promo = code; S.promoOk = r.promo; S.codeMsg = { t: `Code appliqué, vous économisez ${money(r.save)}.` }; } } catch (e) { S.codeMsg = { bad: true, t: e.message }; } render();
  },
  book: async () => {
    if (!S.st.me) { S.back = S.arg; toast('Connectez-vous ou créez un compte, votre choix est conservé.'); return go('compte'); }
    let w = { ...S.who }; if (staff()) { const u = by(S.st.users, S.cli); if (!u) return toast('Choisissez un client.', true); w = { name: u.name, phone: u.phone, birth: u.birth, email: u.email, ...Object.fromEntries(Object.entries(S.who).filter(x => x[1])) }; }
    const r = await run('book', { q: Q({ id: S.arg }), who: w, terms: S.terms, userId: S.cli }); if (!r) return; S.q = { options: [], prot: 'base' }; S.code = ''; S.codeMsg = null; S.who = {}; S.terms = false;
    if (staff()) { go('g-reservations'); openBooking(r.id); toast('Réservation créée.'); } else { go('locations'); payM(r.id); }
  },
  payM: d => payM(d.id), contract: d => contract(B(d.id)), signM: d => signM(d.id),
  cancelM: d => { const b = B(d.id), r = C.refundRate(S.st, b, S.st.now), back = Math.round(Math.max(0, C.paid(b) - b.total * (1 - r))); ask('Annuler la réservation', `Vous avez réglé ${money(C.paid(b))}. Remboursement prévu : <b>${money(back)}</b>.`, 'Annuler la réservation', async () => { if (await run('cancel', { id: b.id }, 'Réservation annulée.')) { closeM(); render(); } }); },
  extM: d => { const b = B(d.id); openM('Prolonger la location', `<form data-form="extend" data-id="${b.id}" class="g"><p>Retour prévu ${dLong(b.to)}.</p>${fld('Nouveau retour', 'to', C.iso(C.t(b.to) + C.D), 'datetime-local', 'required')}<p class="mute" id="extp"></p><div><button>Demander la prolongation</button></div></form>`); extPrice(b); },
  incM: d => openM('Signaler un incident', `<form data-form="incident" data-id="${d.id}" class="g"><p class="note bad">En cas de blessé ou de danger, appelez d’abord les secours : pompiers 180, police 110 ou 111, SAMU 185.</p>${pickr('Nature', 'kind', ['Panne', 'Crevaison', 'Accident', 'Vol', 'Autre'].map(x => [x, x]), '')}${fld('Lieu', 'place', '', 'text', 'required')}<label>Que s’est-il passé ?<textarea name="text" required></textarea></label>${phIn()}<div><button>Envoyer à l’agence</button></div></form>`),
  revM: d => openM('Donner un avis', `<form data-form="review" data-id="${d.id}" class="g">${pickr('Note', 'note', { 5: '5, excellent', 4: '4, très bien', 3: '3, correct', 2: '2, décevant', 1: '1, mauvais' }, 5)}<label>Votre avis<textarea name="text"></textarea></label><div><button>Publier</button></div></form>`),
  signOk: async d => { const c = $('canvas.sign'); if (!S.drawn) return toast('Signez dans le cadre.', true); const o = document.createElement('canvas'); o.width = 480; o.height = Math.round(480 * c.height / c.width); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); if (await run('sign', { id: d.id, img: o.toDataURL('image/png') }, 'Contrat signé.')) { closeM(); render(); if (staff()) openBooking(d.id); } },
  signClear: () => { const c = $('canvas.sign'); c.getContext('2d').clearRect(0, 0, c.width, c.height); S.drawn = false; }
});
function extPrice(b) { const e = $('#extp'), i = $('#i-to'); if (!e || !i) return; const c = C.isDT(i.value) && i.value > b.to ? C.extendCost({ ...S.st }, b, i.value) : null; e.textContent = c ? (c.amount ? `Supplément de ${money(c.amount)} pour ${c.days} jour${c.days > 1 ? 's' : ''}.` : 'Sans supplément.') : 'Choisissez une date après le retour prévu.'; }
function payM(id) {
  const b = B(id), o = b.pack && B(b.pack), two = [b, o].filter(x => x && !['cancelled', 'expired'].includes(x.status)), bal = two.reduce((a, x) => a + Math.max(0, C.balance(x)), 0), down = two.reduce((a, x) => a + Math.max(0, x.quote.down - C.paid(x)), 0), s = S.st.settings;
  openM('Payer la réservation ' + b.ref, `<form data-form="pay" data-id="${id}" class="g">${two.length > 1 ? `<input type="hidden" name="pack" value="1"><p>Un seul paiement pour ${two.map(x => `<b>${label(x)}</b>`).join(' et ')}.</p>` : ''}${two.some(x => x.status === 'pending') && down && down < bal ? `<div class="opt"><label><input type="radio" name="amount" id="pa1" value="${down}" checked><b>Acompte</b><span>${money(down)}</span></label><label><input type="radio" name="amount" id="pa2" value="${bal}"><b>Totalité</b><span>${money(bal)}</span></label></div>` : `<input type="hidden" name="amount" value="${bal}"><p>À régler : <b>${money(bal)}</b></p>`}
${S.st.online ? `<div><button type="button" data-a="payOnline" data-id="${id}">Payer en ligne maintenant</button></div><p class="mute sm">Mobile Money ou carte, sur la page sécurisée du prestataire. Ou déclarez un paiement déjà fait :</p>` : ''}${s.payNumbers ? `<p class="note ok" style="white-space:pre-line">${esc(s.payNumbers)}</p>` : `<p class="mute sm">Envoyez le montant à l’agence avec le moyen choisi, puis notez la référence reçue par SMS.</p>`}${pickr('Moyen de paiement', 'method', Object.entries(C.PAY).filter(x => x[0] !== 'online' && x[0] !== 'card'), 'wave')}${fld('Référence de la transaction', 'ref', '', 'text', 'placeholder="Facultatif en espèces"')}<div><button>Déclarer le paiement</button></div></form>`);
}
A.payOnline = async d => { const f = new FormData($('#dlg form')), r = await run('payOnline', { id: d.id, amount: +f.get('amount'), pack: !!f.get('pack') }); if (r && r.url) location.href = r.url; };
function signM(id) {
  S.drawn = false; const b = B(id); openM('Signer le contrat ' + b.ref, `<p>${label(b)}, du ${dLong(b.from)} au ${dLong(b.to)}, ${money(b.total)}.</p><p class="sm mute">${esc(b.homeId ? S.st.settings.homeTerms : S.st.settings.terms)}</p><canvas class="sign" aria-label="Cadre de signature"></canvas><div class="row"><button data-a="signOk" data-id="${id}">J’accepte et je signe</button><button class="sec" data-a="signClear">Effacer</button></div>`);
  const c = $('canvas.sign'), r = c.getBoundingClientRect(), k = 2; c.width = r.width * k; c.height = r.height * k; const g = c.getContext('2d'); g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1a1030'; let on = false; const at = e => { const q = c.getBoundingClientRect(); return [(e.clientX - q.left) * k, (e.clientY - q.top) * k]; };
  c.onpointerdown = e => { on = true; c.setPointerCapture(e.pointerId); g.beginPath(); g.moveTo(...at(e)); }; c.onpointermove = e => { if (!on) return; g.lineTo(...at(e)); g.stroke(); S.drawn = true; }; c.onpointerup = c.onpointercancel = () => on = false;
}
/* Photos réduites avant envoi pour rester légères sur mobile. */
const phIn = () => `<label>Photos<input type="file" name="ph" id="i-ph" accept="image/*" multiple data-photo></label><div class="ph" id="phs"></div>`;
async function shrink(file) { const u = URL.createObjectURL(file); try { const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('Cette image ne peut pas être lue. Utilisez une photo JPEG ou PNG.')); im.src = u; }); const k = Math.min(1, 1100 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .72); } finally { URL.revokeObjectURL(u); } }

const done = async (action, p, msg) => { if (await run(action, p, msg)) { closeM(); render(); return true; } };
Object.assign(F, {
  login: async p => { if (await run('login', p, 'Bienvenue.')) after(); }, register: async p => { if (await run('register', p, 'Compte créé.')) after(); },
  profile: p => done('profile', p, 'Coordonnées enregistrées.'), password: p => done('password', p, 'Mot de passe changé.'),
  licence: async (p, id, form) => { const f = form.photo.files[0]; let photo = ''; try { if (f) photo = await shrink(f); } catch (e) { return toast(e.message, true); } done('profile', { lic: { num: p.num, exp: p.exp, photo } }, 'Permis envoyé à l’agence.'); },
  pay: (p, id) => done(p.pack ? 'stayPay' : 'pay', { id, amount: +p.amount, method: p.method, ref: p.ref }, 'Paiement transmis à l’agence pour vérification.'),
  extend: (p, id) => done('extend', { id, to: p.to }, 'Demande de prolongation envoyée.'), incident: (p, id) => done('incident', { id, ...p, photos: S.ph }, 'Incident transmis à l’agence.'), review: (p, id) => done('review', { id, note: +p.note, text: p.text }, 'Merci pour votre avis.'),
  message: async (p, id) => { if (await run('message', { id, text: p.text })) { const o = $('#dlg').open; render(); if (o && staff()) openBooking(id); return true; } }
});
function after() { S.who = {}; if (owner()) { S.back = ''; return go('proprietaire'); } if (S.back) { const b = S.back; S.back = ''; go('reserver', b); } else go(staff() ? 'g-jour' : 'locations'); }

/* ---------- Écouteurs ---------- */
function setPath(path, v) { const k = path.split('.'); let o = S; while (k.length > 1) o = o[k.shift()]; o[k[0]] = v; }
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; if (el.dataset.a === 'book') e.preventDefault(); const f = A[el.dataset.a]; if (f) f(el.dataset, el); });
const val = e => e.type === 'checkbox' ? e.checked : e.value;
document.addEventListener('change', async e => {
  const t = e.target, r = t.dataset.r; if (r) { setPath(r, val(t)); if (r === 's.from' && S.s.to <= S.s.from && C.isDT(S.s.from)) S.s.to = C.iso(C.t(S.s.from) + 3 * C.D); if (S.codeMsg && !S.codeMsg.bad) { S.q.promo && A.promo(); } render(); }
  if ('photo' in t.dataset) { try { for (const f of t.files) S.ph.push(await shrink(f)); } catch (x) { toast(x.message, true); } t.value = ''; $('#phs').innerHTML = photos(S.ph); }
});
document.addEventListener('input', e => { const t = e.target; if (t.dataset.i) setPath(t.dataset.i, val(t)); if (t.dataset.l) { setPath(t.dataset.l, t.value); render(); } if (t.id === 'i-to' && t.form && t.form.dataset.form === 'extend') extPrice(B(t.form.dataset.id)); if (t.form && t.form.dataset.live) liveForm(t.form); });
document.addEventListener('submit', async e => { e.preventDefault(); const f = e.target; if (f.dataset.form === 'book') return A.book(); const h = F[f.dataset.form]; if (!h || f.dataset.busy) return; f.dataset.busy = 1; const p = {}; new FormData(f).forEach((v, k) => { if (!(v instanceof File)) p[k] = v; }); f.querySelectorAll('input[type=checkbox][name]').forEach(c => { if (!c.dataset.multi) p[c.name] = c.checked; }); try { const r = await h(p, f.dataset.id, f); if (r && f.isConnected && ['message', 'password', 'secrets'].includes(f.dataset.form)) f.reset(); } finally { delete f.dataset.busy; } });
addEventListener('hashchange', () => { const o = S.view + S.arg; const pv = S.shown; fromHash(); if (o !== S.view + S.arg) { closeM(); const d = depth(S.view) - depth((pv || '').split('|')[0]); turn(() => { render(); scrollTo(0, 0); }, d > 0 ? 'av' : d < 0 ? 'ar' : ''); } });
$('#dlg').addEventListener('close', () => { S.ph = []; if (toastEl.parentNode !== document.body) document.body.append(toastEl); });
