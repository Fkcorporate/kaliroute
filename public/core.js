/* Moteur métier partagé : le serveur et la démonstration exécutent exactement ces règles.
   Les dates sont des chaînes locales « AAAA-MM-JJTHH:MM » (fuseau réglé dans settings.tz). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Core = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const H = 3600e3, D = 24 * H;
  const t = s => Date.parse((s.length === 10 ? s + 'T00:00' : s) + ':00Z');
  const iso = ms => new Date(ms).toISOString().slice(0, 16);
  const day = s => s.slice(0, 10);
  const isDT = s => typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s) && !isNaN(t(s));
  const isD = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(t(s));
  const nowIn = tz => new Intl.DateTimeFormat('sv-SE', { timeZone: tz || 'Africa/Abidjan', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).replace(' ', 'T');
  const fail = m => { const e = new Error(m); e.user = true; throw e; };
  const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
  const num = (v, min = 0, max = 1e10) => { const n = Number(v); if (!isFinite(n) || n < min || n > max) fail('Valeur numérique invalide.'); return n; };
  const int = (v, min, max) => Math.round(num(v, min, max));
  const by = (a, id) => a.find(x => x.id === id);
  const isImg = s => typeof s === 'string' && (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) || /^\/files\/[a-z0-9]+\.(jpg|png|webp)$/.test(s));

  const isStaff = u => !!u && (u.role === 'agent' || u.role === 'admin');
  const LIVE = ['pending', 'confirmed', 'ongoing'];
  const STATUS = { pending: 'À confirmer', confirmed: 'Confirmée', ongoing: 'En cours', done: 'Terminée', cancelled: 'Annulée', expired: 'Expirée' };
  const CATS = { eco: 'Citadine', berline: 'Berline', suv: 'SUV', quatre: '4x4', pickup: 'Pick-up', minibus: 'Minibus', van: 'Utilitaire', prestige: 'Prestige' };
  const BODIES = { city: 'Citadine', sedan: 'Berline', suv: 'SUV', quatre: '4x4', pickup: 'Pick-up', minibus: 'Minibus', van: 'Fourgon' };
  const DOCS = { assurance: 'Assurance', visite: 'Visite technique', carte: 'Carte grise', patente: 'Patente', stationnement: 'Carte de stationnement' };
  const PAY = { wave: 'Wave', orange: 'Orange Money', mtn: 'MTN MoMo', moov: 'Moov Money', card: 'Carte bancaire', virement: 'Virement', cash: 'Espèces en agence', online: 'Paiement en ligne' };
  const PROT = {
    base: { name: 'Essentielle', text: 'Assurance de base, caution complète', factor: 1 },
    confort: { name: 'Confort', text: 'Bris de glace et pneus, caution réduite de moitié', factor: .5 },
    serenite: { name: 'Sérénité', text: 'Tous dommages, caution réduite à 10 %', factor: .1 }
  };
  const ZONES = ['Pare-chocs avant', 'Capot', 'Pare-brise', 'Aile gauche', 'Portes gauches', 'Aile droite', 'Portes droites', 'Toit', 'Coffre', 'Pare-chocs arrière', 'Jantes et pneus', 'Intérieur'];
  const MODULES = {
    chauffeur: 'Location avec chauffeur', delivery: 'Livraison à domicile ou à l’aéroport', protections: 'Formules de protection', oneway: 'Retour dans une autre agence',
    promos: 'Codes promo', loyalty: 'Programme de fidélité', reviews: 'Avis clients', extend: 'Prolongation par le client', messages: 'Messagerie client',
    incidents: 'Déclaration d’incident', gps: 'Suivi GPS', pricing: 'Tarification conseillée', advisor: 'Assistant de choix', euro: 'Affichage en euros',
    owners: 'Espace propriétaire', ghost: 'Détecteur de locations cachées', trust: 'Caution selon la confiance', fines: 'Amendes et péages', reminders: 'Rappels automatiques', voice: 'Demande par la voix ou WhatsApp', network: 'Réseau de secours entre loueurs', fne: 'Facture électronique (FNE)', cars: 'Location de véhicules', homes: 'Résidences meublées', pack: 'Offre résidence et voiture'
  };

  /* ---------- Tarifs ---------- */
  function daysOf(from, to) { return Math.max(1, Math.ceil((t(to) - t(from) - H) / D)); }   // 1 h de tolérance
  function quote(db, q, now, user) {
    const s = db.settings, m = s.modules, v = by(db.vehicles, q.vehicleId);
    if (!v || !v.active) fail('Ce véhicule n’est plus proposé.');
    if (!isDT(q.from) || !isDT(q.to)) fail('Choisissez les dates de départ et de retour.');
    if (t(q.to) - t(q.from) < H) fail('Le retour doit suivre le départ.');
    if (t(q.to) - t(q.from) > 365 * D) fail('La location ne peut pas dépasser un an.');
    const A = by(db.agencies, q.fromAg) || db.agencies[0], B = (m.oneway && by(db.agencies, q.toAg)) || A;
    const n = daysOf(q.from, q.to), lines = [];
    let base = 0;
    for (let i = 0; i < n; i++) {
      const d = iso(t(q.from) + i * D).slice(0, 10), wd = new Date(t(d)).getUTCDay();
      const ps = db.seasons.filter(x => d >= x.from && d <= x.to).map(x => x.pct);
      let k = ps.length ? 1 + Math.max(...ps) / 100 : 1;
      if (wd === 0 || wd === 6) k *= 1 + s.weekendPct / 100;
      base += v.price * k;
    }
    base = Math.round(base);
    lines.push({ k: 'base', label: `Location, ${n} jour${n > 1 ? 's' : ''}`, amount: base });
    const tier = s.tiers.filter(x => n >= x.days).sort((a, b) => b.days - a.days)[0];
    if (tier) lines.push({ k: 'tier', label: `Remise longue durée (${tier.pct} %)`, amount: -Math.round(base * tier.pct / 100) });
    const drv = v.driverOnly || (m.chauffeur && !!q.driver);
    if (drv) lines.push({ k: 'driver', label: 'Chauffeur', amount: s.driverDay * n });
    if (q.outside) lines.push({ k: 'outside', label: 'Trajet hors de la ville', amount: s.outsideDay * n });
    const prot = m.protections && PROT[q.prot] ? q.prot : 'base';
    if (prot !== 'base') lines.push({ k: 'prot', label: 'Protection ' + PROT[prot].name, amount: Math.round(v.price * s.prot[prot] / 100) * n });
    for (const id of new Set(Array.isArray(q.options) ? q.options : [])) {
      const o = by(db.options, id); if (o) lines.push({ k: 'opt', label: o.name, amount: o.per === 'day' ? o.price * n : o.price });
    }
    if (m.delivery && q.delivery) lines.push({ k: 'delivery', label: 'Livraison à l’adresse indiquée', amount: s.deliveryFee });
    if (B.id !== A.id) lines.push({ k: 'oneway', label: 'Retour à ' + B.name, amount: s.onewayFee });
    if (v.agency !== A.id) lines.push({ k: 'transfer', label: 'Acheminement du véhicule', amount: s.transferFee });
    let sub = lines.reduce((a, l) => a + l.amount, 0), promo = null;
    if (m.promos && str(q.promo)) {
      const code = str(q.promo, 30).toUpperCase(), p = db.promos.find(x => x.code === code && x.active);
      const used = db.bookings.filter(b => b.q.promo === code && !['cancelled', 'expired'].includes(b.status)).length;
      if (!p || (p.until && day(now) > p.until) || (p.max && used >= p.max)) promo = { error: 'Ce code n’est pas valable.' };
      else if (n < (p.minDays || 1)) promo = { error: `Ce code demande au moins ${p.minDays} jours.` };
      else { const a = Math.min(sub, p.kind === 'pct' ? Math.round(sub * p.value / 100) : p.value); promo = { code }; lines.push({ k: 'promo', label: 'Code ' + code, amount: -a }); sub -= a; }
    }
    if (m.loyalty && q.usePoints && user && user.points > 0) {
      const pts = Math.min(user.points, Math.floor(sub * .3 / s.pointValue));
      if (pts > 0) { lines.push({ k: 'points', label: `${pts} points de fidélité`, amount: -pts * s.pointValue, pts }); sub -= pts * s.pointValue; }
    }
    const tr = m.trust && user && user.role === 'client' ? user.trust || trust(db, user) : null, cut = tr ? 1 - tr.pct / 100 : 1;
    const total = Math.max(0, Math.round(sub / 5) * 5);                      // les paiements mobiles exigent un multiple de 5
    if (total !== sub) lines.push({ k: 'round', label: 'Arrondi', amount: total - sub });
    return {
      days: n, lines, total, promo, driver: drv, prot, tax: Math.round(total - total / (1 + s.taxPct / 100)),
      deposit: drv ? 0 : Math.round(v.deposit * PROT[prot].factor * cut / 500) * 500, trust: tr && tr.pct && !drv ? tr : null, km: n * v.kmDay, down: Math.ceil(total * s.downPct / 100 / 5) * 5
    };
  }

  /* ---------- Disponibilité ---------- */
  function busy(db, vid, now, except) {
    const g = db.settings.bufferH * H, out = [];
    for (const b of db.bookings) if (b.vehicleId === vid && b.id !== except && LIVE.includes(b.status)) {
      const end = b.status === 'ongoing' ? Math.max(t(b.to), t(now)) : t(b.to);
      out.push([iso(t(b.from) - g), iso(end + g)]);
    }
    for (const x of db.maint) if (x.vehicleId === vid && x.status !== 'done' && x.from && x.to) out.push([x.from + 'T00:00', x.to + 'T23:59']);
    return out;
  }
  const clash = (ranges, from, to) => ranges.some(r => from < r[1] && to > r[0]);
  const isFree = (db, vid, from, to, now, except) => !clash(busy(db, vid, now, except), from, to);

  /* ---------- Argent ---------- */
  const due = b => b.total + b.extras.reduce((a, x) => a + x.amount, 0);
  const paid = b => b.payments.filter(p => p.status === 'ok' && p.kind !== 'caution').reduce((a, p) => a + (p.kind === 'refund' ? -p.amount : p.amount), 0);
  const balance = b => (['cancelled', 'expired'].includes(b.status) ? b.fee || 0 : due(b)) - paid(b);
  function refundRate(db, b, now) { const h = (t(b.from) - t(now)) / H; return h >= db.settings.cancelFull ? 1 : h >= db.settings.cancelHalf ? .5 : 0; }

  function returnCosts(db, b, r, now) {
    const s = db.settings, v = by(db.vehicles, b.vehicleId), out = [];
    const km = r.km - b.out.km, over = Math.max(0, km - b.km);
    if (over) out.push({ k: 'km', label: `${over} km au-delà du forfait`, amount: over * v.kmPrice });
    const fuel = Math.max(0, b.out.fuel - r.fuel);
    if (fuel) out.push({ k: 'fuel', label: `Carburant manquant (${fuel}/8)`, amount: fuel * s.fuelEighth });
    const late = Math.max(0, (t(now) - t(b.to)) / H - 1);
    if (late > 0) { const h = Math.ceil(late); out.push({ k: 'late', hours: h, label: `Retard de ${h} h`, amount: Math.round(Math.min(h * v.price / 6, Math.ceil(h / 24) * v.price * 1.5) / 5) * 5 }); }
    for (const d of r.damages || []) if (d.cost > 0) out.push({ k: 'dmg', label: 'Dommage : ' + d.zone, amount: d.cost });
    return out;
  }

  /* ---------- Alertes et conseils ---------- */
  const waits = a => !a.closed && a.msgs.length > 0 && a.msgs[a.msgs.length - 1].role === 'client';
  function alerts(db, now) {
    const out = [], today = day(now), A = (lvl, text, go) => out.push({ lvl, text, go });
    for (const b of db.bookings) {
      const v = by(db.vehicles, b.vehicleId), n = `${b.ref} (${v.brand} ${v.model})`;
      if (b.status === 'ongoing' && b.to < now) A(3, `Retour en retard : ${n}, ${b.who.name}`, 'b:' + b.id);
      if (b.status === 'confirmed' && b.from < now) A(2, `Départ non effectué : ${n}`, 'b:' + b.id);
      if (b.status === 'pending' && !b.payments.some(p => p.status === 'declared')) A(2, `À confirmer : ${n}`, 'b:' + b.id);
      if (b.payments.some(p => p.status === 'declared')) A(2, `Paiement à vérifier : ${n}`, 'b:' + b.id);
      if (b.ext && b.ext.status === 'asked') A(2, `Prolongation demandée : ${n}`, 'b:' + b.id);
      if (b.status === 'done' && b.dep.status === 'held') A(1, `Caution à rendre : ${n}`, 'b:' + b.id);
      if (b.messages.length && b.messages[b.messages.length - 1].role === 'client') A(1, `Message sans réponse : ${n}`, 'b:' + b.id);
      if (['confirmed', 'ongoing'].includes(b.status) && b.quote.driver && !b.driverId) A(2, `Chauffeur à affecter : ${n}`, 'b:' + b.id);
    }
    for (const a of db.asks) if (waits(a)) A(2, `Question sans réponse : ${a.name}, ${a.title}`, 'msgs');
    for (const i of db.incidents) if (i.status === 'open') A(3, `Incident ouvert : ${i.text.slice(0, 60)}`, 'b:' + i.bookingId);
    for (const u of db.users) if (u.role === 'client' && u.lic && u.lic.status === 'sent') A(1, `Permis à vérifier : ${u.name}`, 'u:' + u.id);
    for (const L of sameLic(db)) A(2, `Même numéro de permis sur plusieurs comptes : ${L.map(u => u.name).join(', ')}`, 'u:' + L[L.length - 1].id);
    for (const v of db.vehicles) if (v.active) {
      const n = `${v.brand} ${v.model} ${v.plate}`;
      for (const k in DOCS) { const d = v.docs[k]; if (!d) continue; const left = Math.round((t(d) - t(today)) / D); if (left < 0) A(3, `${DOCS[k]} expirée : ${n}`, 'v:' + v.id); else if (left <= 30) A(1, `${DOCS[k]} expire dans ${left} j : ${n}`, 'v:' + v.id); }
      const km = v.oil + db.settings.oilEvery - v.km; if (km <= 0) A(3, `Vidange dépassée de ${-km} km : ${n}`, 'v:' + v.id); else if (km <= 500) A(1, `Vidange dans ${km} km : ${n}`, 'v:' + v.id);
      if (db.settings.modules.gps && v.gps && v.gps.speed > db.settings.speedMax) A(3, `Vitesse de ${v.gps.speed} km/h : ${n}`, 'gps');
    }
    if (db.settings.modules.homes) homeAlerts(db, now, A);
    if (db.settings.modules.ghost) for (const g of db.ghosts) if (g.status === 'open' && seen(db, g)) { const v = by(db.vehicles, g.vehicleId); A(3, `${Math.round(g.km)} km sans contrat : ${v.brand} ${v.model} ${v.plate}`, 'gps'); }
    for (const f of db.fines) if (!f.bookingId && !f.driverId && f.status === 'open') A(2, `${f.kind === 'peage' ? 'Péage' : 'Amende'} sans conducteur trouvé : ${by(db.vehicles, f.vehicleId).plate}`, 'fines');
    if (db.settings.modules.reminders) { const n = db.outbox.filter(o => o.status === 'todo').length; if (n) A(1, `${n} rappel${n > 1 ? 's' : ''} à envoyer`, 'msgs'); }
    for (const b of db.bookings) if (b.fne && b.fneStale) A(2, `Facture certifiée à corriger : ${b.ref}`, 'b:' + b.id);
    return out.sort((a, b) => b.lvl - a.lvl);
  }
  function occupancy(db, vid, from, to) {
    let ms = 0; for (const b of db.bookings) if (b.vehicleId === vid && ['pending', 'confirmed', 'ongoing', 'done'].includes(b.status)) ms += Math.max(0, Math.min(t(b.to), t(to)) - Math.max(t(b.from), t(from)));
    return Math.min(1, ms / (t(to) - t(from)));
  }
  function advice(db, now) {
    const end = iso(t(now) + 14 * D), out = [];
    for (const v of db.vehicles) if (v.active) {
      const o = occupancy(db, v.id, now, end); let pct = 0;
      if (o >= .7) pct = 10; else if (o === 0) pct = -15; else if (o < .2) pct = -8;
      if (pct) out.push({ id: v.id, occ: o, pct, price: Math.round(v.price * (1 + pct / 100) / 500) * 500 });
    }
    return out.sort((a, b) => b.pct - a.pct);
  }
  /* Assistant : note chaque véhicule selon le besoin et dit pourquoi. */
  function advise(db, q, now) {
    return db.vehicles.filter(v => v.active && v.seats >= q.pax && (!q.from || isFree(db, v.id, q.from, q.to, now))).map(v => {
      let s = 50; const why = [];
      if (q.road === 'piste') { if (['quatre', 'pickup'].includes(v.body)) { s += 30; why.push('passe partout, même sur piste'); } else if (v.body === 'suv') { s += 12; why.push('garde au sol correcte'); } else s -= 30; }
      if (q.road === 'ville') { if (v.body === 'city') { s += 20; why.push('facile à garer en ville'); } else if (['quatre', 'pickup', 'van'].includes(v.body)) s -= 12; }
      if (q.road === 'route') { if (['sedan', 'suv', 'quatre'].includes(v.body)) { s += 14; why.push('confortable sur longue distance'); } }
      if (v.bags >= q.bags) { s += 8; if (q.bags) why.push(`place pour ${v.bags} bagages`); } else s -= 12 * (q.bags - v.bags);
      s -= Math.max(0, v.seats - q.pax - 3) * 3;
      if (q.budget) { if (v.price <= q.budget) { s += 15; why.push('dans votre budget'); } else s -= Math.min(45, (v.price / q.budget - 1) * 60); }
      return { id: v.id, s, why };
    }).sort((a, b) => b.s - a.s).slice(0, 3);
  }

  /* ---------- Ce que chaque personne a le droit de voir ---------- */
  const PUB = ['id', 'brand', 'model', 'year', 'cat', 'body', 'color', 'seats', 'doors', 'gear', 'fuel', 'bags', 'price', 'deposit', 'kmDay', 'kmPrice', 'agency', 'photo', 'photos', 'features', 'driverOnly', 'minAge', 'active'];
  const pick = (o, ks) => Object.fromEntries(ks.filter(k => k in o).map(k => [k, o[k]]));
  const IDKIND = { cni: 'Carte nationale d’identité', passport: 'Passeport', sejour: 'Titre de séjour ou carte consulaire' };
  const licKey = l => l && l.num ? l.num.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  function sameLic(db) { const m = {}; for (const u of db.users) { const k = u.role === 'client' && licKey(u.lic); if (k && k.length > 4) (m[k] = m[k] || []).push(u); } return Object.values(m).filter(L => L.length > 1); }
  /* Pièces d'identité : effacées un certain temps après la dernière location, sauf litige ou location à venir. Renvoie les fichiers à supprimer. */
  function idKeep(db, u) { const L = [...db.bookings, ...db.stays].filter(b => b.userId === u.id); if (u.idHold) return u.idHold; if (L.some(b => LIVE.includes(b.status))) return 'Location en cours ou à venir'; if (L.some(b => b.status === 'done' && balance(b) > 0)) return 'Somme encore due'; if (L.some(b => b.status === 'done' && b.dep.status === 'held')) return 'Caution non réglée'; if (db.incidents.some(i => i.status === 'open' && L.some(b => b.id === i.bookingId))) return 'Incident ouvert'; return ''; }
  function idEnd(db, u) { const L = [...db.bookings, ...db.stays].filter(b => b.userId === u.id && b.status === 'done'), last = L.reduce((a, b) => { const e = (b.homeId ? b.out : b.in) ? (b.homeId ? b.out : b.in).at : b.to; return e > a ? e : a; }, [(u.lic || {}).at || '', (u.sel || {}).at || ''].sort().at(-1)); return last ? day(iso(t(last) + db.settings.idDays * D)) : ''; }
  function purgeIds(db, now) { const out = []; for (const u of db.users) { const l = u.lic || {}, x = u.sel || {}; if (u.role !== 'client' || !(l.photo || l.back || l.idPhoto || x.piece || x.verso || x.selfie) || idKeep(db, u)) continue; const e = idEnd(db, u); if (!e || day(now) <= e) continue; for (const k of ['photo', 'back', 'idPhoto']) { if (l[k]) out.push(l[k]); if (u.lic) l[k] = ''; } if (u.lic) { l.status = 'gone'; l.gone = day(now); } for (const k of ['piece', 'verso', 'selfie']) if (x[k]) { out.push(x[k]); x[k] = ''; x.gone = day(now); } db.log.push({ at: now, who: 'Système', text: `Pièces d’identité effacées : ${u.name}` }); } return out; }
  const pubUser = u => { const { pass, ...r } = u; return r; };
  function view(db, me, now) {
    const staff = isStaff(me);
    const s = db.settings, withTrust = u => u.role === 'client' && s.modules.trust ? { ...pubUser(u), trust: trust(db, u) } : pubUser(u);
    const st = {
      now, me: me ? withTrust(me) : null, settings: s, agencies: db.agencies, options: db.options, seasons: db.seasons,
      reviews: db.reviews.filter(r => staff || r.visible).map(r => pick(r, ['id', 'vehicleId', 'homeId', 'name', 'note', 'text', 'at', 'reply', ...(staff ? ['visible', 'flag'] : [])])),
      asks: staff ? db.asks : me ? db.asks.filter(a => a.userId === me.id) : [],
      vehicles: db.vehicles.filter(v => staff || v.active).map(v => staff ? v : pick(v, PUB)),
      busy: Object.fromEntries(db.vehicles.map(v => [v.id, busy(db, v.id, now)]))
    };
    if (s.modules.homes) { st.homes = db.homes.filter(h => staff || h.active).map(h => staff ? h : pick(h, HPUB)); st.homeBusy = Object.fromEntries(db.homes.map(h => [h.id, homeBusy(db, h.id)])); } else { st.homes = []; st.homeBusy = {}; }
    if (staff) Object.assign(st, { stays: db.stays, cleans: db.cleans, homeOff: db.homeOff, taxes: db.taxes });
    if (staff) Object.assign(st, {
      bookings: db.bookings, users: db.users.filter(u => me.role === 'admin' || u.role === 'client' || u.role === 'owner').map(withTrust), fines: db.fines, moves: db.moves, ghosts: db.ghosts, payouts: me.role === 'admin' ? db.payouts : [], outbox: db.outbox.slice(-150), gpsKey: me.role === 'admin' ? db.gpsKey : '', links: me.role === 'admin' ? linked(db) : {}, drivers: db.drivers, maint: db.maint, incidents: db.incidents, promos: db.promos,
      expenses: db.expenses, log: me.role === 'admin' ? db.log.slice(-200) : [], alerts: alerts(db, now), advice: advice(db, now)
    });
    else if (me && me.role === 'owner') st.own = ownerReport(db, me.id);
    else if (me) {
      st.bookings = db.bookings.filter(b => b.userId === me.id).map(b => { const { notes, ...r } = b; const d = by(db.drivers, b.driverId); r.driverInfo = d ? pick(d, ['name', 'phone']) : null; r.plate = LIVE.includes(b.status) ? by(db.vehicles, b.vehicleId).plate : ''; return r; });
      st.stays = db.stays.filter(b => b.userId === me.id).map(b => { const { notes, ...r } = b, h = by(db.homes, b.homeId); r.home = pick(h, HPUB); if (['confirmed', 'ongoing'].includes(b.status)) { r.address = h.address; if (b.payments.length && paid(b) >= b.quote.down) r.access = h.access; } return r; });
      st.incidents = db.incidents.filter(i => st.bookings.some(b => b.id === i.bookingId));
    }
    return st;
  }

  /* ---------- Actions ---------- */
  function sweep(db, now) {
    if (db.asks.length && db.asks.some(a => t(now) - t(a.at) > 365 * D)) db.asks = db.asks.filter(a => t(now) - t(a.at) <= 365 * D);      // une question sans suite s'efface au bout d'un an
    for (const b of [...db.bookings, ...db.stays]) if (b.status === 'pending' && !b.payments.some(p => p.status !== 'refused') && t(now) - t(b.at) > db.settings.holdH * H) { b.status = 'expired'; b.fee = 0; giveBack(db, b); }
  }
  function giveBack(db, b) { const l = b.quote.lines.find(x => x.k === 'points'), u = by(db.users, b.userId); if (l && u && !b.ptsBack) { u.points += l.pts; b.ptsBack = true; } }
  function autoConfirm(db, b) { if (b.status === 'pending' && paid(b) >= b.quote.down) b.status = 'confirmed'; }
  /* Un paiement de pack porte sur le séjour et sur la voiture : les deux moitiés vivent et meurent ensemble. */
  function halves(db, b, p) { const o = p.twin && (by(db.bookings, p.twin.b) || by(db.stays, p.twin.b)), q = o && by(o.payments, p.twin.p); return q ? [[b, p], [o, q]] : [[b, p]]; }
  function settle(db, b, p, status, ref) { for (const [x, y] of halves(db, b, p)) if (y.status !== 'ok') { y.status = status; if (ref) y.ref = str(ref, 60); if (status === 'ok') autoConfirm(db, x); } }
  function confirmPayment(db, bookingId, payId, ref) {                       // appelé par le serveur après contrôle auprès du prestataire
    const b = by(db.bookings, bookingId) || by(db.stays, bookingId), p = b && by(b.payments, payId); if (p && p.status !== 'ok') settle(db, b, p, 'ok', ref);
  }

  const SAVE = {
    vehicles: (x, db) => {
      if (!BODIES[x.body] || !CATS[x.cat]) fail('Type de véhicule inconnu.'); if (!by(db.agencies, x.agency)) fail('Choisissez une agence.');
      if (!str(x.brand) || !str(x.model) || !str(x.plate)) fail('Marque, modèle et immatriculation sont obligatoires.');
      if (db.vehicles.some(v => v.id !== x.id && v.plate.toUpperCase() === str(x.plate).toUpperCase())) fail('Cette immatriculation existe déjà.');
      const docs = {}; for (const k in DOCS) docs[k] = isD(x.docs && x.docs[k]) ? x.docs[k] : '';
      return { brand: str(x.brand, 40), model: str(x.model, 40), plate: str(x.plate, 20), year: int(x.year, 1980, 2100), cat: x.cat, body: x.body, color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#d8d8dc', seats: int(x.seats, 1, 60), doors: int(x.doors, 1, 8), gear: x.gear === 'auto' ? 'auto' : 'manuelle', fuel: str(x.fuel, 20), bags: int(x.bags, 0, 60), price: int(x.price), deposit: int(x.deposit), kmDay: int(x.kmDay), kmPrice: int(x.kmPrice), agency: x.agency, photos: (Array.isArray(x.photos) ? x.photos : isImg(x.photo) ? [x.photo] : []).filter(isImg).slice(0, 8), features: (Array.isArray(x.features) ? x.features : str(x.features).split(',')).map(f => str(f, 40)).filter(Boolean).slice(0, 12), driverOnly: !!x.driverOnly, minAge: int(x.minAge, 18, 40), active: !!x.active, ownerId: (db.users.find(u => u.id === x.ownerId && u.role === 'owner') || {}).id || '', ownerPct: int(x.ownerPct || 0, 0, 100), km: int(x.km), oil: int(x.oil), cost: int(x.cost || 0), docs };
    },
    agencies: x => { if (!str(x.name)) fail('Nom obligatoire.'); return { name: str(x.name, 60), address: str(x.address, 120), phone: str(x.phone, 30), hours: str(x.hours, 80), lat: num(x.lat || 0, -90, 90), lng: num(x.lng || 0, -180, 180) }; },
    options: x => { if (!str(x.name)) fail('Nom obligatoire.'); return { name: str(x.name, 60), price: int(x.price), per: x.per === 'day' ? 'day' : 'rent' }; },
    seasons: x => { if (!isD(x.from) || !isD(x.to) || x.to < x.from) fail('Dates de saison invalides.'); return { name: str(x.name, 60), from: x.from, to: x.to, pct: num(x.pct, -80, 300) }; },
    promos: x => { const code = str(x.code, 30).toUpperCase().replace(/\s/g, ''); if (!code) fail('Code obligatoire.'); const kind = x.kind === 'fix' ? 'fix' : 'pct'; return { code, kind, value: num(x.value, 0, kind === 'pct' ? 100 : 1e9), minDays: int(x.minDays || 1), until: isD(x.until) ? x.until : '', max: int(x.max || 0), active: !!x.active }; },
    drivers: x => { if (!str(x.name)) fail('Nom obligatoire.'); return { name: str(x.name, 60), phone: str(x.phone, 30), langs: str(x.langs, 80), licExp: isD(x.licExp) ? x.licExp : '', active: !!x.active }; },
    maint: (x, db) => { if (!by(db.vehicles, x.vehicleId)) fail('Véhicule inconnu.'); if (!isD(x.from) || !isD(x.to) || x.to < x.from) fail('Dates d’immobilisation invalides.'); return { vehicleId: x.vehicleId, type: str(x.type, 60) || 'Entretien', from: x.from, to: x.to, cost: int(x.cost || 0), km: int(x.km || 0), note: str(x.note), photo: isImg(x.photo) ? x.photo : '', status: x.status === 'done' ? 'done' : 'plan' }; },
    expenses: (x, db) => { if (!isD(x.date)) fail('Date invalide.'); return { label: str(x.label, 80), date: x.date, amount: int(x.amount), photo: isImg(x.photo) ? x.photo : '', vehicleId: by(db.vehicles, x.vehicleId) ? x.vehicleId : '', homeId: by(db.homes, x.homeId) ? x.homeId : '' }; },
    homes: (x, db) => {
      if (!str(x.name) || !str(x.area) || !str(x.commune)) fail('Nom, quartier et commune sont obligatoires.'); if (!HTYPES[x.type]) fail('Type de résidence inconnu.'); if (!ZTAX[x.zone]) fail('Choisissez la zone de la taxe de nuitée.');
      const inv = (Array.isArray(x.items) ? x.items : str(x.items, 4000).split('\n').map(l => { const m = /^\s*(\d+)\s*x?\s+([^:]+?)(?:\s*:\s*([\d\s]+))?\s*$/i.exec(l); return m ? { n: +m[1], name: m[2], cost: +(m[3] || '0').replace(/\s/g, '') } : l.trim() ? { n: 1, name: l.trim(), cost: 0 } : null; })).filter(Boolean).slice(0, 80).map(i => ({ name: str(i.name, 60), n: int(i.n, 1, 500), cost: int(i.cost || 0) }));
      const hm = (v, d) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d;
      return { name: str(x.name, 60), type: x.type, area: str(x.area, 60), commune: str(x.commune, 60), zone: x.zone, address: str(x.address, 200), access: str(x.access, 600), guests: int(x.guests, 1, 40), beds: int(x.beds, 1, 40), baths: int(x.baths, 1, 20), night: int(x.night, 1), week: int(x.week || 0), month: int(x.month || 0), cleanFee: int(x.cleanFee || 0), deposit: int(x.deposit || 0), minNights: int(x.minNights || 1, 1, 60), inHour: hm(x.inHour, '14:00'), outHour: hm(x.outHour, '11:00'), features: (Array.isArray(x.features) ? x.features : str(x.features, 600).split(',')).map(f => str(f, 40)).filter(Boolean).slice(0, 16), items: inv, photos: (Array.isArray(x.photos) ? x.photos : []).filter(isImg).slice(0, 8), hue: /^#[0-9a-f]{6}$/i.test(x.hue) ? x.hue : '#d9573f', ownerId: (db.users.find(u => u.id === x.ownerId && u.role === 'owner') || {}).id || '', ownerPct: int(x.ownerPct || 0, 0, 100), active: !!x.active };
    },
    homeOff: (x, db) => { if (!by(db.homes, x.homeId)) fail('Résidence inconnue.'); if (!isD(x.from) || !isD(x.to) || x.to <= x.from) fail('La fin doit suivre le début.'); return { homeId: x.homeId, from: x.from, to: x.to, reason: str(x.reason, 80) || 'Bloqué' }; }
  };
  const ADMIN_ONLY = ['agencies', 'options', 'seasons', 'promos'];

  function act(db, me, action, p, ctx) {
    p = p || {}; const now = ctx.now, s = db.settings, staff = isStaff(me), admin = me && me.role === 'admin';
    sweep(db, now);
    const log = (text) => { db.log.push({ at: now, who: me ? me.name : 'Système', text }); if (db.log.length > 2000) db.log.splice(0, 500); };
    const need = (ok, m) => { if (!ok) fail(m || 'Action non autorisée.'); };
    const img = x => { if (!isImg(x)) fail('Image invalide.'); if (x.length > 1500000) fail('Image trop lourde.'); return x.startsWith('data:') && ctx.file ? ctx.file(x) : x; };
    const vault = x => { if (typeof x !== 'string' || !x.startsWith('data:') || !isImg(x)) fail('Image invalide.'); if (x.length > 1500000) fail('Image trop lourde.'); return ctx.vault ? ctx.vault(x) : img(x); };      // pièces d'identité : rangées à part
    const imgs = a => (Array.isArray(a) ? a : []).slice(0, 12).map(img);
    const find = i => by(db.bookings, i) || by(db.stays, i), CAR = ['extend', 'extendOk', 'driver', 'swap', 'out', 'in', 'incident'];
    const bk = () => { const b = CAR.includes(action) ? by(db.bookings, p.id) : find(p.id); need(me && b && (staff || b.userId === me.id), 'Réservation introuvable.'); return b; };
    const sbk = () => { need(staff); return bk(); };

    switch (action) {
      /* ----- client ----- */
      case 'book': {
        need(me, 'Connectez-vous pour réserver.'); need(me.role !== 'owner', 'Un compte propriétaire ne réserve pas. Utilisez un compte client.');
        let u = me; if (staff) { u = by(db.users, p.userId); need(u && u.role === 'client', 'Choisissez un client.'); }
        need(!u.blocked, 'Ce compte ne peut pas réserver. Contactez l’agence.');
        const q = p.q || {}, quoteR = quote(db, q, now, u), v = by(db.vehicles, q.vehicleId);
        if (quoteR.promo && quoteR.promo.error) fail(quoteR.promo.error);
        need(t(q.from) >= t(now) - (staff ? D : H / 2), 'La date de départ est déjà passée.');
        need(isFree(db, v.id, q.from, q.to, now), 'Ce véhicule vient d’être réservé sur ces dates. Choisissez-en un autre.');
        const w = p.who || {}, who = { name: str(w.name, 80), phone: str(w.phone, 30), email: str(w.email, 120), birth: str(w.birth, 10), flight: str(w.flight, 30), second: str(w.second, 80), org: str(w.org, 80), ncc: str(w.ncc, 12).toUpperCase().replace(/\s/g, '') };
        need(!who.ncc || /^\d{7}[A-Z]$/.test(who.ncc), 'Le numéro de compte contribuable compte 7 chiffres et une lettre.');
        need(who.name && who.phone.replace(/\D/g, '').length >= 8, 'Indiquez le nom et un téléphone valable.');
        if (!quoteR.driver) { need(isD(who.birth), 'Indiquez la date de naissance du conducteur.'); const age = (t(q.from) - t(who.birth)) / (365.25 * D); need(age >= v.minAge, `Le conducteur doit avoir au moins ${v.minAge} ans pour ce véhicule.`); }
        const deliv = s.modules.delivery && q.delivery; if (deliv) need(str(q.address), 'Indiquez l’adresse de livraison.');
        need(p.terms || staff, 'Acceptez les conditions de location.');
        const A = by(db.agencies, q.fromAg) || db.agencies[0], B = s.modules.oneway && by(db.agencies, q.toAg) || A;
        const b = {
          id: ctx.id(), ref: 'L' + String(++db.seq).padStart(5, '0'), userId: u.id, vehicleId: v.id, from: q.from, to: q.to, fromAg: A.id, toAg: B.id, at: now, status: staff ? 'confirmed' : 'pending', who,
          q: { options: (q.options || []).filter(o => by(db.options, o)), prot: quoteR.prot, driver: quoteR.driver, outside: !!q.outside, promo: quoteR.promo ? quoteR.promo.code : '', delivery: !!deliv, address: deliv ? str(q.address, 200) : '' },
          quote: quoteR, total: quoteR.total, km: quoteR.km, extras: [], payments: [], dep: { amount: quoteR.deposit, status: 'none', kept: 0 }, messages: [], out: null, in: null, sign: '', driverId: '', ext: null, notes: '', own: v.ownerId ? { id: v.ownerId, pct: v.ownerPct } : null
        };
        const pts = quoteR.lines.find(l => l.k === 'points'); if (pts) u.points -= pts.pts;
        db.bookings.push(b); if (!u.phone) u.phone = who.phone; if (!u.birth && who.birth) u.birth = who.birth;
        log(`Réservation ${b.ref} créée`); return { id: b.id };
      }
      case 'promo': {
        const u = staff ? null : me, a = quote(db, { ...p.q, promo: '' }, now, u), b = quote(db, p.q || {}, now, u); if (!b.promo || b.promo.error) return { error: b.promo ? b.promo.error : 'Saisissez un code.' };
        const { code, kind, value, minDays, active } = db.promos.find(x => x.code === b.promo.code); return { promo: { code, kind, value, minDays, active }, save: a.total - b.total };
      }
      case 'pay': {                                                            // paiement déclaré par le client, à vérifier par l’agence
        const b = bk(), amount = int(p.amount, 1), method = PAY[p.method] ? p.method : fail('Moyen de paiement inconnu.');
        need(!['cancelled', 'expired'].includes(b.status), 'Cette réservation est close.');
        const kind = staff && ['loc', 'refund'].includes(p.kind) ? p.kind : 'loc';
        if (kind === 'loc') need(amount <= Math.max(0, balance(b)), 'Le montant dépasse le reste à payer.'); else need(amount <= paid(b), 'Le remboursement dépasse le montant encaissé.');
        if (!staff) need(str(p.ref) || method === 'cash', 'Indiquez la référence de la transaction.');
        const x = { id: ctx.id(), at: now, amount, method, ref: str(p.ref, 60), kind, status: staff ? 'ok' : p.online ? 'online' : 'declared', by: me.name };
        const o = p.pack && kind === 'loc' && b.pack && find(b.pack); if (o) fail('Utilisez le paiement groupé.');
        b.payments.push(x); autoConfirm(db, b); log(`${kind === 'refund' ? 'Remboursement' : 'Paiement'} de ${amount} sur ${b.ref}`); return { id: x.id };
      }
      case 'cancel': {
        const b = bk(); if (b.pack) { const o = find(b.pack); if (o) o.pack = ''; b.pack = ''; } need(['pending', 'confirmed'].includes(b.status), 'Cette réservation ne peut plus être annulée.');
        const r = staff && p.free ? 1 : refundRate(db, b, now); b.fee = Math.min(paid(b), Math.round(b.total * (1 - r))); b.status = 'cancelled'; b.why = str(p.why); giveBack(db, b);
        log(`Réservation ${b.ref} annulée`); return { refund: paid(b) - b.fee };
      }
      case 'extend': {
        const b = bk(); need(s.modules.extend || staff, 'La prolongation en ligne est désactivée.'); need(['confirmed', 'ongoing'].includes(b.status), 'Cette location ne peut pas être prolongée.');
        need(isDT(p.to) && p.to > b.to, 'La nouvelle date doit suivre le retour prévu.');
        need(isFree(db, b.vehicleId, b.from, p.to, now, b.id), 'Le véhicule est réservé juste après. Contactez l’agence.');
        const add = extendCost(db, b, p.to);
        b.ext = { to: p.to, amount: add.amount, days: add.days, status: 'asked' }; if (staff) return act(db, me, 'extendOk', { id: b.id, ok: true }, ctx); log(`Prolongation demandée sur ${b.ref}`); return;
      }
      case 'extendOk': {
        const b = sbk(); need(b.ext && b.ext.status === 'asked', 'Aucune demande en attente.');
        if (p.ok) {
          need(isFree(db, b.vehicleId, b.from, b.ext.to, now, b.id), 'Le véhicule n’est plus libre sur cette période.');
          b.to = b.ext.to; b.km += b.ext.days * by(db.vehicles, b.vehicleId).kmDay; if (b.ext.amount) b.extras.push({ k: 'ext', label: `Prolongation de ${b.ext.days} jour${b.ext.days > 1 ? 's' : ''}`, amount: b.ext.amount }); b.ext.status = 'ok';
        } else b.ext.status = 'no';
        log(`Prolongation ${p.ok ? 'acceptée' : 'refusée'} sur ${b.ref}`); return;
      }
      case 'sign': { const b = bk(); need(['pending', 'confirmed'].includes(b.status) && !b.sign, 'Ce contrat ne peut plus être signé.'); b.sign = img(p.img); b.signAt = now; log(`Contrat ${b.ref} signé`); return; }
      case 'message': { need(s.modules.messages); const b = bk(), text = str(p.text, 1000); need(text, 'Écrivez un message.'); b.messages.push({ at: now, by: me.name, role: staff ? 'staff' : 'client', text }); return; }
      case 'incident': { need(s.modules.incidents); const b = bk(); need(b.status === 'ongoing' || staff, 'Un incident se déclare pendant la location.'); need(str(p.text), 'Décrivez l’incident.'); db.incidents.push({ id: ctx.id(), bookingId: b.id, vehicleId: b.vehicleId, at: now, kind: str(p.kind, 40), text: str(p.text, 1000), place: str(p.place, 120), photos: imgs(p.photos), status: 'open' }); log(`Incident déclaré sur ${b.ref}`); return; }
      case 'review': { need(s.modules.reviews); const b = bk(); need(b.userId === me.id && b.status === 'done' && !b.reviewed, 'Cet avis n’est pas possible.'); db.reviews.push({ id: ctx.id(), ...(b.homeId ? { homeId: b.homeId } : { vehicleId: b.vehicleId }), bookingId: b.id, name: me.name.split(' ')[0], note: int(p.note, 1, 5), text: str(p.text, 600), at: now, visible: true }); b.reviewed = true; return; }
      case 'profile': {
        need(me); if ('name' in p) { need(str(p.name), 'Le nom est obligatoire.'); me.name = str(p.name, 80); me.phone = str(p.phone, 30); me.birth = isD(p.birth) ? p.birth : ''; }
        if (p.lic) { need(str(p.lic.num) && isD(p.lic.exp), 'Indiquez le numéro et la date d’expiration du permis.'); need(p.lic.exp > day(now), 'Ce permis est expiré.'); const o = me.lic || {}, nx = {}; for (const k of ['photo', 'back', 'idPhoto']) nx[k] = p.lic[k] ? vault(p.lic[k]) : o[k] || ''; if (ctx.drop) for (const k in nx) if (o[k] && o[k] !== nx[k]) ctx.drop(o[k]); me.lic = { num: str(p.lic.num, 40), exp: p.lic.exp, ...nx, idKind: IDKIND[p.lic.idKind] ? p.lic.idKind : o.idKind || 'cni', status: 'sent', at: now }; }
        return;
      }
      case 'fav': { need(me); me.fav = me.fav || []; const i = me.fav.indexOf(p.id); if (i < 0) me.fav.push(str(p.id, 40)); else me.fav.splice(i, 1); return; }

      /* ----- agence ----- */
      case 'confirm': { const b = sbk(); need(b.status === 'pending', 'Déjà traitée.'); b.status = 'confirmed'; log(`Réservation ${b.ref} confirmée`); return; }
      case 'payOk': { const b = sbk(), x = by(b.payments, p.pay); need(x && x.status === 'declared', 'Paiement déjà traité.'); settle(db, b, x, p.ok ? 'ok' : 'refused'); log(`Paiement ${p.ok ? 'validé' : 'refusé'} sur ${b.ref}`); return; }
      case 'driver': {
        const b = sbk(); if (!p.driverId) { b.driverId = ''; return; } const d = by(db.drivers, p.driverId); need(d && d.active, 'Chauffeur indisponible.');
        need(!db.bookings.some(x => x.id !== b.id && x.driverId === d.id && LIVE.includes(x.status) && b.from < x.to && b.to > x.from), 'Ce chauffeur est déjà pris sur ces dates.'); b.driverId = d.id; log(`${d.name} affecté à ${b.ref}`); return;
      }
      case 'swap': { const b = sbk(); need(['pending', 'confirmed'].includes(b.status)); const v = by(db.vehicles, p.vehicleId); need(v && v.active && isFree(db, v.id, b.from, b.to, now, b.id), 'Ce véhicule n’est pas libre sur ces dates.'); b.vehicleId = v.id; b.own = v.ownerId ? { id: v.ownerId, pct: v.ownerPct } : null; log(`Véhicule changé sur ${b.ref}`); return; }
      case 'note': { sbk().notes = str(p.text, 2000); return; }
      case 'out': {
        const b = sbk(), v = by(db.vehicles, b.vehicleId), u = by(db.users, b.userId); need(b.status === 'confirmed', 'La réservation doit être confirmée.');
        need(!db.bookings.some(x => x.vehicleId === v.id && x.status === 'ongoing'), 'Ce véhicule n’est pas encore rentré.');
        if (!b.quote.driver) need(!s.needLicence || (u.lic && u.lic.status === 'ok'), 'Vérifiez d’abord le permis du client (fiche client).');
        if (!b.quote.driver && u.lic && u.lic.exp && u.lic.exp < day(b.to)) fail('Le permis du client expire avant la fin de la location.'); if (!b.quote.driver && s.needId) need(p.idok, 'Comparez la personne, le permis et la pièce d’identité, puis cochez la case.');
        need(b.sign, 'Le client doit d’abord signer le contrat.'); need(!b.quote.driver || b.driverId, 'Affectez d’abord un chauffeur.');
        const km = int(p.km); need(km >= v.km, `Le compteur ne peut pas être inférieur à ${v.km} km.`); need(!b.dep.amount || p.dep, 'Confirmez la réception de la caution.');
        b.out = { at: now, km, fuel: int(p.fuel, 0, 8), marks: (p.marks || []).filter(z => ZONES.includes(z)), photos: imgs(p.photos), by: me.name, idok: !b.quote.driver && !!p.idok }; odo(db, v, km, now, ctx.id(), me.name); v.km = km; b.status = 'ongoing'; if (b.dep.amount) b.dep.status = 'held'; log(`Départ ${b.ref}`); return;
      }
      case 'in': {
        const b = sbk(), v = by(db.vehicles, b.vehicleId), u = by(db.users, b.userId); need(b.status === 'ongoing', 'Ce véhicule n’est pas sorti.');
        const r = { at: now, km: int(p.km), fuel: int(p.fuel, 0, 8), damages: (p.damages || []).filter(d => ZONES.includes(d.zone)).map(d => ({ zone: d.zone, cost: int(d.cost || 0) })), photos: imgs(p.photos), by: me.name };
        need(r.km >= b.out.km, `Le compteur ne peut pas être inférieur à ${b.out.km} km.`);
        b.extras.push(...returnCosts(db, b, r, now)); b.in = r; b.status = 'done'; v.km = r.km; v.agency = b.toAg;
        if (s.modules.loyalty) u.points += Math.floor(b.total / s.pointsPer); log(`Retour ${b.ref}`); return;
      }
      case 'dep': {
        const b = sbk(); need(b.dep.status === 'held' && b.status === 'done', 'Aucune caution à rendre.'); const keep = int(p.keep || 0, 0, b.dep.amount); need(keep <= Math.max(0, balance(b)), 'La retenue dépasse le reste à payer.');
        b.dep.kept = keep; b.dep.status = 'released'; if (keep) b.payments.push({ id: ctx.id(), at: now, amount: keep, method: 'cash', ref: 'Retenue sur caution', kind: 'loc', status: 'ok', by: me.name }); log(`Caution ${b.ref} rendue, ${keep} retenus`); return;
      }
      case 'extra': { const b = sbk(); need(!['cancelled', 'expired'].includes(b.status)); need(str(p.label), 'Indiquez un libellé.'); b.extras.push({ label: str(p.label, 80), amount: Math.round(num(p.amount, -1e9)) }); if (b.fne) b.fneStale = true; log(`Frais ajoutés sur ${b.ref}`); return; }
      case 'incidentDone': { need(staff); const i = by(db.incidents, p.id); need(i); i.status = 'done'; i.answer = str(p.text); return; }
      case 'modeSimple': { need(staff); me.full = !p.on; return; }
      case 'reviewReply': { need(staff); const r = by(db.reviews, p.id), text = str(p.text, 600); need(r, 'Avis introuvable.'); need(text, 'Écrivez votre réponse.'); r.reply = { text, at: now }; log(`Réponse à l’avis de ${r.name}`); return; }
      case 'reviewFlag': { need(staff); const r = by(db.reviews, p.id), text = str(p.text, 600); need(r, 'Avis introuvable.'); need(!r.flag, 'Cet avis est déjà signalé.'); need(text, 'Expliquez le problème.'); r.flag = now; log(`Avis de ${r.name} signalé`); return { id: r.id, text }; }
      /* Questions posées avant de réserver : un fil par client et par annonce. */
      case 'ask': {
        need(s.modules.messages, 'Ce loueur ne reçoit pas de questions ici.'); need(me, 'Connectez-vous pour écrire au loueur.'); need(me.role === 'client', 'Utilisez un compte client pour poser une question.'); need(!me.blocked, 'Ce compte ne peut pas écrire. Contactez l’agence.');
        const text = str(p.text, 1000), x = p.kind === 'h' ? s.modules.homes && by(db.homes, p.item) : by(db.vehicles, p.item); need(x && x.active, 'Cette annonce n’est plus en ligne.'); need(text, 'Écrivez votre question.');
        let a = db.asks.find(y => y.userId === me.id && y.item === x.id); if (!a) { need(db.asks.filter(y => y.userId === me.id).length < 20, 'Vous avez déjà beaucoup de questions en cours chez ce loueur.'); db.asks.push(a = { id: ctx.id(), userId: me.id, name: me.name, kind: p.kind === 'h' ? 'h' : 'v', item: x.id, title: x.name || `${x.brand} ${x.model}`, at: now, msgs: [] }); }
        need(a.msgs.slice(-5).filter(m => m.role === 'client').length < 5, 'Attendez la réponse du loueur avant d’écrire encore.'); a.msgs.push({ at: now, by: me.name, role: 'client', text }); a.at = now; a.closed = false; return { id: a.id };
      }
      case 'answer': { need(staff); const a = by(db.asks, p.id), text = str(p.text, 1000); need(a, 'Question introuvable.'); need(text, 'Écrivez votre réponse.'); a.msgs.push({ at: now, by: me.name, role: 'staff', text }); if (a.msgs.length > 200) a.msgs.splice(0, 50); a.at = now; a.seen = false; return; }
      case 'askClose': { need(staff); const a = by(db.asks, p.id); need(a, 'Question introuvable.'); a.closed = true; return; }
      case 'askSeen': { need(me); for (const a of db.asks) if (a.userId === me.id) a.seen = true; return; }
      case 'reviewShow': { need(staff); const r = by(db.reviews, p.id); need(r); r.visible = !r.visible; return; }
      case 'lic': { need(staff); const u = by(db.users, p.id); need(u && u.lic); need(!p.ok || u.lic.exp > day(now), 'Ce permis est expiré.'); u.lic.status = p.ok ? 'ok' : 'refused'; u.lic.why = p.ok ? '' : str(p.why, 200); u.lic.by = me.name; log(`Permis ${p.ok ? 'validé' : 'refusé'} : ${u.name}`); return; }
      case 'idHold': { need(staff); const u = by(db.users, p.id); need(u && u.role === 'client'); u.idHold = p.on ? str(p.why, 200) || 'Litige' : ''; log(`Pièces de ${u.name} ${p.on ? 'conservées : ' + u.idHold : 'à nouveau effacées automatiquement'}`); return; }
      case 'block': { need(staff); const u = by(db.users, p.id); need(u && u.role === 'client'); u.blocked = !u.blocked; u.blockWhy = str(p.why); log(`${u.name} ${u.blocked ? 'bloqué' : 'débloqué'}`); return; }
      case 'client': { need(staff); need(str(p.name) && str(p.phone), 'Nom et téléphone obligatoires.'); const u = { id: ctx.id(), role: 'client', name: str(p.name, 80), phone: str(p.phone, 30), email: '', birth: isD(p.birth) ? p.birth : '', points: 0, at: now, lic: str(p.licNum) && isD(p.licExp) ? { num: str(p.licNum, 40), exp: p.licExp, photo: '', status: 'ok' } : null }; db.users.push(u); log(`Client ${u.name} créé`); return { id: u.id }; }
      case 'price': { need(admin); const v = by(db.vehicles, p.id); need(v); v.price = int(p.price, 1); log(`Tarif ${v.brand} ${v.model} : ${v.price}`); return; }
      case 'oil': { need(staff); const v = by(db.vehicles, p.id); need(v); v.oil = v.km; db.maint.push({ id: ctx.id(), vehicleId: v.id, type: 'Vidange', from: day(now), to: day(now), cost: int(p.cost || 0), km: v.km, note: '', status: 'done' }); log(`Vidange ${v.plate}`); return; }
      case 'save': {
        need(staff); const c = p.col; need(Object.hasOwn(SAVE, c)); if (ADMIN_ONLY.includes(c)) need(admin, 'Réservé à l’administrateur.'); const old = p.item && by(db[c], p.item.id), x = SAVE[c]({ ...(p.item || {}) }, db);
        if (c === 'homes') { if (x.photos) x.photos = x.photos.map(img); if (old && !admin) { x.ownerId = old.ownerId; x.ownerPct = old.ownerPct; } }
        if (c === 'vehicles') {
          x.photos = x.photos.map(img); x.photo = x.photos[0] || '';
          if (x.active && !(old && old.active) && ctx.limit && db.vehicles.filter(v => v.active).length >= ctx.limit) fail(`Votre formule est limitée à ${ctx.limit} véhicules actifs.`);
          if (old && x.km < old.km) need(admin, 'Seul l’administrateur peut baisser un kilométrage.'); if (old) odo(db, old, x.km, now, ctx.id(), me.name); if (old && !admin) { x.ownerId = old.ownerId; x.ownerPct = old.ownerPct; }
        }
        if (x.photo) x.photo = img(x.photo); if (old) Object.assign(old, x); else db[c].push({ id: ctx.id(), ...x }); log(`${old ? 'Modification' : 'Ajout'} : ${x.name || x.code || x.label || x.type || x.brand + ' ' + x.model}`); return;
      }
      case 'remove': {
        need(admin, 'Réservé à l’administrateur.'); const c = p.col; need(Object.hasOwn(SAVE, c)); if (c === 'maint' || c === 'expenses') { const o = by(db[c], p.id), v = o && by(db.vehicles, o.vehicleId); if (v && v.ownerId) db.log.push({ at: now, who: me.name, text: `Dépense supprimée sur ${v.plate} : ${o.amount || o.cost} F` }); } const i = db[c].findIndex(x => x.id === p.id); need(i >= 0);
        if (c === 'vehicles') need(!db.bookings.some(b => b.vehicleId === p.id), 'Ce véhicule a un historique : désactivez-le plutôt.');
        if (c === 'homes') need(!db.stays.some(b => b.homeId === p.id), 'Cette résidence a un historique : désactivez-la plutôt.');
        if (c === 'agencies') need(db.agencies.length > 1 && !db.vehicles.some(v => v.agency === p.id) && !db.bookings.some(b => b.fromAg === p.id || b.toAg === p.id), 'Cette agence est utilisée.');
        if (c === 'drivers') need(!db.bookings.some(b => b.driverId === p.id && LIVE.includes(b.status)), 'Ce chauffeur a une mission en cours.');
        db[c].splice(i, 1); log('Suppression dans ' + c); return;
      }
      case 'settings': {
        need(admin); const n = {}; for (const k of ['company', 'phone', 'whatsapp', 'address', 'rccm', 'payNumbers', 'ncc', 'fnePoint', 'fneEstab']) if (k in p) n[k] = str(p[k], 300); if ('terms' in p) n.terms = str(p.terms, 20000);
        for (const k of ['weekendPct', 'driverDay', 'outsideDay', 'deliveryFee', 'onewayFee', 'transferFee', 'taxPct', 'downPct', 'bufferH', 'holdH', 'cancelFull', 'cancelHalf', 'fuelEighth', 'oilEvery', 'speedMax', 'pointsPer', 'pointValue', 'ghostKm', 'odoKm', 'fineFee', 'netShare', 'airportFee', 'packPct', 'homeLateFee', 'idDays']) if (k in p) n[k] = num(p[k], ['pointsPer', 'pointValue', 'oilEvery'].includes(k) ? 1 : 0);
        if ('downPct' in n) num(n.downPct, 0, 100); if (p.modules) { n.modules = {}; for (const k in MODULES) n.modules[k] = !!p.modules[k]; } if ('needLicence' in p) n.needLicence = !!p.needLicence; if ('needId' in p) n.needId = !!p.needId; if ('idDays' in n) int(n.idDays, 7, 365); if ('autoSend' in p) n.autoSend = !!p.autoSend; if ('taxGuest' in p) n.taxGuest = !!p.taxGuest; if ('packPct' in n) num(n.packPct, 0, 100); if ('homeTerms' in p) n.homeTerms = str(p.homeTerms, 20000);
        if (p.modules && !p.modules.cars && !p.modules.homes) fail('Gardez au moins une activité : véhicules ou résidences.'); if (['TVA', 'TVAB', 'TVAC', 'TVAD'].includes(p.fneTax)) n.fneTax = p.fneTax; if ('netShare' in n) num(n.netShare, 0, 100);
        if (p.trust1 !== undefined) n.trustTiers = [1, 2, 3].map(i => ({ n: int(p['trustN' + i], 1, 100), pct: num(p['trust' + i], 0, 90) })).sort((a, b) => a.n - b.n); Object.assign(s, n); log('Réglages modifiés'); return;
      }
      /* ----- propriétaires, mouvements, amendes, messages ----- */
      case 'owner': { need(admin, 'Réservé à l’administrateur.'); need(str(p.name) && str(p.phone), 'Nom et téléphone obligatoires.'); const o = p.id && by(db.users, p.id), x = { name: str(p.name, 80), phone: str(p.phone, 30), city: str(p.city, 60), payTo: str(p.payTo, 120) }; if (o) { need(o.role === 'owner'); Object.assign(o, x); } else db.users.push({ id: ctx.id(), role: 'owner', email: '', points: 0, at: now, ...x }); log(`Propriétaire ${x.name} enregistré`); return; }
      case 'payout': { need(admin, 'Réservé à l’administrateur.'); const o = by(db.users, p.id); need(o && o.role === 'owner'); const a = int(p.amount, 1); need(a <= Math.max(0, ownerReport(db, o.id).balance), 'Le versement dépasse la part disponible.'); db.payouts.push({ id: ctx.id(), ownerId: o.id, at: now, amount: a, method: PAY[p.method] ? p.method : 'virement', ref: str(p.ref, 60), by: me.name }); log(`Versement de ${a} à ${o.name}`); return; }
      case 'move': { need(staff); need(by(db.vehicles, p.vehicleId), 'Véhicule inconnu.'); need(isDT(p.from) && isDT(p.to) && p.to > p.from && t(p.to) - t(p.from) <= 3 * D, 'Un déplacement interne dure trois jours au plus.'); need(str(p.reason), 'Indiquez le motif.'); db.moves.push({ id: ctx.id(), vehicleId: p.vehicleId, from: p.from, to: p.to, km: int(p.km || 0, 0, 2000), reason: str(p.reason, 200), by: me.name, at: now, late: t(p.from) < t(now) - H }); log(`Déplacement interne déclaré : ${str(p.reason, 60)}`); return; }
      case 'ghostWhy': { need(staff); const g = by(db.ghosts, p.id); need(g && g.status !== 'ok', 'Déjà traité.'); need(str(p.text), 'Écrivez l’explication.'); g.why = str(p.text, 400); g.whyBy = me.name; g.whyAt = now; g.status = 'why'; log(`Explication donnée pour ${Math.round(g.km)} km`); return; }
      case 'ghostEnd': { const g = by(db.ghosts, p.id), v = g && by(db.vehicles, g.vehicleId); need(me && g && (v.ownerId ? v.ownerId === me.id : admin), 'Seul le propriétaire du véhicule peut répondre.'); need(g.status !== 'open' || !p.ok, 'L’agence n’a pas encore donné d’explication.'); g.status = p.ok ? 'ok' : 'no'; g.endAt = now; log(`Kilomètres ${p.ok ? 'acceptés' : 'contestés'} par ${me.name}`); return; }
      case 'fine': {
        need(staff); const v = by(db.vehicles, p.vehicleId); need(v, 'Choisissez un véhicule.'); need(isDT(p.at) && p.at <= now, 'Indiquez la date et l’heure de l’infraction ou du passage.'); const amount = int(p.amount, 1), ref = str(p.ref, 60); need(!ref || !db.fines.some(f => f.ref === ref && f.vehicleId === v.id), 'Cette référence est déjà enregistrée.');
        const f = { id: ctx.id(), vehicleId: v.id, at: p.at, kind: p.kind === 'peage' ? 'peage' : 'amende', amount, ref, place: str(p.place, 120), photo: p.photo ? img(p.photo) : '', status: 'open', bookingId: '', driverId: '' }, b = db.bookings.find(x => x.vehicleId === v.id && x.out && x.out.at <= p.at && (x.in ? x.in.at : now) >= p.at);
        if (b && b.quote.driver && f.kind === 'amende') { f.driverId = b.driverId; f.status = 'done'; f.ref2 = b.ref; }
        else if (b) { f.bookingId = b.id; f.status = 'done'; b.extras.push({ k: 'fine', fineId: f.id, label: `${f.kind === 'peage' ? 'Péage' : 'Amende'} du ${dfr(p.at)}${ref ? ', ' + ref : ''}`, amount: amount + (f.kind === 'amende' ? s.fineFee : 0) }); if (b.fne) b.fneStale = true; }
        db.fines.push(f); log(`${f.kind === 'peage' ? 'Péage' : 'Amende'} de ${amount} sur ${v.plate}`); return { bookingId: f.bookingId, driverId: f.driverId };
      }
      case 'fineDel': { need(admin, 'Réservé à l’administrateur.'); const i = db.fines.findIndex(f => f.id === p.id); need(i >= 0); const b = by(db.bookings, db.fines[i].bookingId); if (b) { b.extras = b.extras.filter(x => x.fineId !== p.id); if (b.fne) b.fneStale = true; } db.fines.splice(i, 1); log('Amende ou péage supprimé'); return; }
      case 'msgDone': { need(staff); const o = by(db.outbox, p.id); need(o && ['todo', 'fail'].includes(o.status), 'Déjà traité.'); o.status = p.skip ? 'skip' : 'sent'; o.via = 'manuel'; o.sentAt = now; return; }
      case 'offer': { const o = by(db.offers, p.id); need(o, 'Cette proposition a expiré.'); return o.q; }
      /* ----- résidences ----- */
      case 'stay': case 'stayPay': case 'guests': case 'stayIn': case 'stayOut': case 'clean': case 'stayExt': case 'taxPaid': return Sejour[action]({ db, me, p, now, s, staff, admin, log, need, img, imgs, find, bk, ctx, act });
      default: fail('Action inconnue.');
    }
  }
  function extendCost(db, b, to) { const v = by(db.vehicles, b.vehicleId), s = db.settings, days = Math.max(0, daysOf(b.from, to) - daysOf(b.from, b.to)); return { days, amount: days * (v.price + (b.quote.driver ? s.driverDay : 0) + (b.q.outside ? s.outsideDay : 0) + (b.quote.prot !== 'base' ? Math.round(v.price * s.prot[b.quote.prot] / 100) : 0)) }; }

  /* ---------- Données de départ (exemples à remplacer dans l’espace gérant) ---------- */
  function seed(now, demo) {
    const plus = n => day(iso(t(now) + n * D)), y = +now.slice(0, 4);
    const db = {
      v: 1, seq: 0, bookings: [], users: [], drivers: [], maint: [], incidents: [], reviews: [], expenses: [], log: [], fines: [], moves: [], ghosts: [], payouts: [], outbox: [], offers: [], track: {}, sent: {}, chats: {}, done: [],
      settings: {
        company: 'Kaliroute', phone: '', whatsapp: '', address: 'Abidjan, Côte d’Ivoire', rccm: '', tz: 'Africa/Abidjan', payNumbers: '',
        weekendPct: 10, tiers: [{ days: 7, pct: 10 }, { days: 14, pct: 15 }, { days: 30, pct: 25 }], driverDay: 15000, outsideDay: 10000, prot: { confort: 12, serenite: 22 }, deliveryFee: 10000, onewayFee: 35000, transferFee: 20000, taxPct: 18, downPct: 30,
        bufferH: 2, holdH: 24, cancelFull: 48, cancelHalf: 24, fuelEighth: 6000, oilEvery: 5000, speedMax: 120, pointsPer: 1000, pointValue: 10, needLicence: true,
        terms: 'Le conducteur présente un permis valable et une pièce d’identité au départ. Le véhicule est rendu à la date prévue, avec le même niveau de carburant. Les kilomètres au-delà du forfait, le carburant manquant, le retard et les dommages non couverts par la protection choisie sont facturés au retour. La sous-location et la conduite par une personne non déclarée sont interdites. Toute panne ou tout accident se signale sans délai à l’agence.',
        modules: Object.fromEntries(Object.keys(MODULES).map(k => [k, demo || !['homes', 'pack'].includes(k)]))
      },
      agencies: [
        { id: 'plateau', name: 'Abidjan Plateau', address: 'Plateau, Abidjan', phone: '', hours: 'Lun. à sam., 7 h 30 à 19 h', lat: 5.3237, lng: -4.0197 },
        { id: 'aeroport', name: 'Aéroport d’Abidjan', address: 'Port-Bouët, Abidjan', phone: '', hours: 'Tous les jours, 6 h à 23 h', lat: 5.2568, lng: -3.9292 },
        { id: 'yakro', name: 'Yamoussoukro', address: 'Yamoussoukro', phone: '', hours: 'Lun. à sam., 8 h à 18 h', lat: 6.8206, lng: -5.2768 }],
      options: [{ id: 'siege', name: 'Siège enfant', price: 3000, per: 'day' }, { id: 'wifi', name: 'Wifi à bord', price: 4000, per: 'day' }, { id: 'cond2', name: 'Conducteur supplémentaire', price: 10000, per: 'rent' }, { id: 'glaciere', name: 'Glacière', price: 5000, per: 'rent' }],
      seasons: [{ id: 'fetes', name: 'Fêtes de fin d’année', from: `${y}-12-20`, to: `${y + 1}-01-04`, pct: 25 }],
      promos: [{ id: 'p1', code: 'BIENVENUE', kind: 'pct', value: 10, minDays: 2, until: '', max: 0, active: true }]
    };
    const V = (id, brand, model, year, cat, body, color, seats, gear, fuel, bags, price, deposit, agency, km, features, x) => db.vehicles.push({ id, brand, model, year, cat, body, color, seats, doors: body === 'pickup' ? 4 : 5, gear, fuel, bags, price, deposit, agency, km, features, kmDay: 200, kmPrice: Math.round(price / 200 / 25) * 25 || 100, photo: '', driverOnly: false, minAge: price > 60000 ? 25 : 21, active: true, plate: 'EX-' + String(100 + db.vehicles.length) + '-CI', oil: km - 2600, cost: 0, docs: { assurance: plus(150), visite: plus(120), carte: '', patente: `${y + 1}-12-31`, stationnement: `${y + 1}-12-31` }, gps: null, ...x });
    db.vehicles = [];
    V('picanto', 'Kia', 'Picanto', 2023, 'eco', 'city', '#f2b01e', 4, 'manuelle', 'Essence', 1, 20000, 100000, 'plateau', 31200, ['Climatisation', 'Bluetooth']);
    V('swift', 'Suzuki', 'Swift', 2024, 'eco', 'city', '#d92f3a', 5, 'auto', 'Essence', 2, 25000, 120000, 'aeroport', 18400, ['Climatisation', 'Apple CarPlay', 'Caméra de recul']);
    V('corolla', 'Toyota', 'Corolla', 2023, 'berline', 'sedan', '#c9ced6', 5, 'auto', 'Hybride', 3, 40000, 200000, 'aeroport', 42150, ['Climatisation', 'Apple CarPlay', 'Régulateur']);
    V('elantra', 'Hyundai', 'Elantra', 2022, 'berline', 'sedan', '#27549c', 5, 'auto', 'Essence', 3, 35000, 180000, 'plateau', 58900, ['Climatisation', 'Bluetooth', 'Caméra de recul']);
    V('tucson', 'Hyundai', 'Tucson', 2024, 'suv', 'suv', '#7a2333', 5, 'auto', 'Diesel', 4, 55000, 300000, 'plateau', 22700, ['Climatisation bizone', 'Toit panoramique', 'Apple CarPlay']);
    V('rav4', 'Toyota', 'RAV4', 2023, 'suv', 'suv', '#eceae6', 5, 'auto', 'Hybride', 4, 60000, 300000, 'aeroport', 36800, ['Climatisation bizone', 'Apple CarPlay', 'Aide au stationnement']);
    V('prado', 'Toyota', 'Land Cruiser Prado', 2023, 'quatre', 'quatre', '#2c3036', 7, 'auto', 'Diesel', 5, 95000, 600000, 'plateau', 47300, ['Quatre roues motrices', '7 places', 'Sièges en cuir']);
    V('fortuner', 'Toyota', 'Fortuner', 2022, 'quatre', 'quatre', '#8d9299', 7, 'auto', 'Diesel', 4, 80000, 500000, 'yakro', 71500, ['Quatre roues motrices', '7 places', 'Climatisation arrière']);
    V('hilux', 'Toyota', 'Hilux', 2023, 'pickup', 'pickup', '#e9e9ea', 5, 'manuelle', 'Diesel', 6, 65000, 400000, 'yakro', 64200, ['Quatre roues motrices', 'Benne bâchée', 'Climatisation']);
    V('hiace', 'Toyota', 'Hiace', 2022, 'minibus', 'minibus', '#f4f4f2', 14, 'manuelle', 'Diesel', 10, 75000, 400000, 'aeroport', 88400, ['14 places', 'Climatisation arrière', 'Prises USB'], { driverOnly: true });
    V('master', 'Renault', 'Master', 2021, 'van', 'van', '#ffffff', 3, 'manuelle', 'Diesel', 40, 50000, 300000, 'plateau', 95300, ['Volume 10 m³', 'Porte latérale', 'Climatisation']);
    V('classee', 'Mercedes-Benz', 'Classe E', 2024, 'prestige', 'sedan', '#17191d', 5, 'auto', 'Diesel', 3, 150000, 1000000, 'plateau', 12800, ['Sièges en cuir', 'Climatisation trizone', 'Wifi à bord'], { driverOnly: true });
    migrate(db); db.homes = homeSeed(); if (demo) { fill(db, now); homeFill(db, now); }
    return db;
  }
  /* Activité d’exemple, produite par les vraies actions pour rester cohérente. */
  function fill(db, now) {
    let n = 0; const id = () => 'x' + (++n), real = now, at = (d, h) => iso(t(day(real)) + d * D + h * H);
    const U = (i, name, role, x) => db.users.push({ id: i, name, role, phone: '+225 07 00 00 05 5' + db.users.length, email: '', birth: '1990-05-14', points: 0, at: at(-200, 9), lic: role === 'client' ? { num: 'EX-' + i.toUpperCase(), exp: at(900, 0).slice(0, 10), photo: '', status: 'ok' } : null, ...x });
    U('admin', 'Gérant démo', 'admin'); U('agent', 'Agent démo', 'agent');
    U('awa', 'Awa Exemple', 'client', { points: 420 }); U('marc', 'Marc Exemple', 'client'); U('fatou', 'Fatou Exemple', 'client'); U('jean', 'Jean Exemple', 'client'); U('nadia', 'Nadia Exemple', 'client'); U('paul', 'Paul Exemple', 'client');
    U('didier', 'Didier Exemple', 'owner', { city: 'Paris', phone: '+33 6 39 98 00 55', payTo: 'Virement mensuel' });
    for (const [i, pc] of [['prado', 70], ['fortuner', 70], ['tucson', 65]]) Object.assign(by(db.vehicles, i), { ownerId: 'didier', ownerPct: pc });
    db.drivers.push({ id: 'd1', name: 'Ibrahim Exemple', phone: '+225 05 00 00 05 51', langs: 'Français, anglais', licExp: at(400, 0).slice(0, 10), active: true }, { id: 'd2', name: 'Serge Exemple', phone: '+225 05 00 00 05 52', langs: 'Français, baoulé', licExp: at(300, 0).slice(0, 10), active: true });
    const adm = by(db.users, 'admin'), sig = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const go = (vid, uid, d0, d1, upto, x = {}) => {
      const u = by(db.users, uid), v = by(db.vehicles, vid), A = (a, p, w) => act(db, adm, a, p, { now: w, id });
      const from = at(d0, x.h || 9), to = at(d1, x.h2 || 10), made = iso(Math.min(t(from) - 5 * D, t(real) - (x.ago || 30) * H));
      const r = A('book', { userId: uid, who: { name: u.name, phone: u.phone, birth: u.birth }, q: { vehicleId: vid, from, to, fromAg: x.ag || v.agency, toAg: x.back, options: x.opt || [], prot: x.prot, driver: x.drv, outside: x.out } }, made), b = by(db.bookings, r.id);
      if (upto === 'pending') { b.status = 'pending'; b.payments.push({ id: id(), at: made, amount: b.quote.down, method: 'wave', ref: 'EXEMPLE-01', kind: 'loc', status: 'declared', by: u.name }); return b; }
      A('pay', { id: b.id, amount: upto === 'confirmed' ? b.quote.down : b.total, method: x.pay || 'wave', ref: 'EXEMPLE' }, made); b.sign = sig; b.signAt = made; if (b.quote.driver) b.driverId = x.d || 'd1';
      if (upto === 'confirmed') return b;
      A('out', { idok: true, id: b.id, km: v.km, fuel: 8, dep: true, marks: [] }, from); if (upto === 'ongoing') return b;
      A('in', { id: b.id, km: v.km + daysOf(from, to) * (x.kmd || 130), fuel: x.fuel ?? 8, damages: [] }, to); const o = Math.max(0, balance(b)); if (o) A('pay', { id: b.id, amount: o, method: 'cash' }, to); if (b.dep.status === 'held' && !x.keep) A('dep', { id: b.id }, to); return b;
    };
    go('rav4', 'marc', -160, -154, 'done'); go('corolla', 'awa', -150, -146, 'done'); go('prado', 'fatou', -128, -122, 'done', { prot: 'confort' }); go('swift', 'jean', -120, -114, 'done'); go('hiace', 'nadia', -101, -97, 'done', { d: 'd2' });
    go('tucson', 'awa', -92, -86, 'done'); go('hilux', 'paul', -83, -72, 'done', { kmd: 240 }); go('elantra', 'marc', -66, -61, 'done'); go('classee', 'fatou', -58, -55, 'done'); go('picanto', 'jean', -50, -42, 'done'); go('fortuner', 'nadia', -38, -31, 'done', { fuel: 6 });
    const r1 = go('rav4', 'awa', -29, -24, 'done'), r2 = go('prado', 'marc', -26, -17, 'done', { prot: 'serenite' }); go('corolla', 'fatou', -20, -13, 'done'); go('hiace', 'paul', -15, -11, 'done'); go('master', 'jean', -12, -9, 'done'); go('tucson', 'nadia', -9, -4, 'done', { keep: 1 });
    go('swift', 'fatou', -4, -1, 'ongoing', { h2: 10 }); go('prado', 'awa', -2, 5, 'ongoing', { prot: 'confort', opt: ['siege'] }); go('corolla', 'nadia', -3, 0, 'ongoing', { h2: 23 }); go('hilux', 'marc', -5, 4, 'ongoing', { out: true });
    go('rav4', 'jean', 1, 6, 'confirmed', { opt: ['wifi'] }); go('hiace', 'nadia', 1, 3, 'confirmed', { d: 'd2' }); go('classee', 'marc', 2, 4, 'confirmed'); go('picanto', 'paul', 3, 9, 'pending'); go('elantra', 'fatou', 2, 10, 'confirmed'); go('fortuner', 'awa', 9, 14, 'confirmed', { h: 8 }); go('tucson', 'jean', 5, 8, 'pending');
    for (const [v, lat, lng, sp] of [['swift', 5.3599, -3.9866, 34], ['prado', 6.8161, -5.2742, 0], ['corolla', 5.3364, -4.0267, 12], ['hilux', 7.6906, -5.0303, 128], ['rav4', 5.2568, -3.9292, 0], ['tucson', 5.3237, -4.0197, 0]]) by(db.vehicles, v).gps = { lat, lng, speed: sp, at: real };
    const pic = by(db.vehicles, 'elantra'); pic.oil = pic.km - 5240; const mas = by(db.vehicles, 'master'); mas.docs.visite = at(12, 0).slice(0, 10); const swf = by(db.vehicles, 'swift'); swf.oil = swf.km - 4700;
    db.maint.push({ id: id(), vehicleId: 'master', type: 'Freins arrière', from: at(1, 0).slice(0, 10), to: at(2, 0).slice(0, 10), cost: 85000, km: mas.km, note: 'Plaquettes et disques', status: 'plan' }, { id: id(), vehicleId: 'hilux', type: 'Pneus', from: at(-70, 0).slice(0, 10), to: at(-69, 0).slice(0, 10), cost: 320000, km: 66000, note: '', status: 'done' }, { id: id(), vehicleId: 'prado', type: 'Vidange', from: at(-40, 0).slice(0, 10), to: at(-40, 0).slice(0, 10), cost: 65000, km: 47300, note: '', status: 'done' });
    db.expenses.push({ id: id(), label: 'Assurance de la flotte', date: at(-25, 0).slice(0, 10), amount: 450000, vehicleId: '' }, { id: id(), label: 'Lavage', date: at(-6, 0).slice(0, 10), amount: 45000, vehicleId: '' });
    const run = db.bookings.find(b => b.vehicleId === 'hilux' && b.status === 'ongoing'); db.incidents.push({ id: id(), bookingId: run.id, vehicleId: 'hilux', at: at(-1, 15), kind: 'Crevaison', text: 'Pneu avant droit crevé, roue de secours montée.', place: 'Route de Bouaké', photos: [], status: 'open' });
    const awa = db.bookings.find(b => b.vehicleId === 'prado' && b.status === 'ongoing'); awa.messages.push({ at: at(0, 1), by: 'Awa Exemple', role: 'client', text: 'Bonjour, puis-je rendre le véhicule à l’aéroport plutôt qu’au Plateau ?' });
    by(db.users, 'paul').lic.status = 'sent';
    for (const [d, h, la, ln, sp] of [[-1, 18, 6.8206, -5.2768, 0], [-1, 19, 6.9, -5.24, 62], [-1, 20, 7.08, -5.17, 71], [-1, 21, 7.02, -5.2, 48], [-1, 23, 6.8206, -5.2768, 0]]) gpsPoint(db, 'fortuner', { lat: la, lng: ln, speed: sp }, at(d, h), id());
    db.ghosts.push({ id: id(), kind: 'compteur', vehicleId: 'tucson', from: at(-20, 9), to: at(-9, 9), km: 46, status: 'why', why: 'Essai après changement des plaquettes.', whyBy: 'Agent démo', whyAt: at(-8, 10), found: at(-9, 9) });
    db.moves.push({ id: id(), vehicleId: 'tucson', from: at(-3, 14), to: at(-3, 16), km: 12, reason: 'Lavage et plein', by: 'Agent démo', at: at(-3, 13), late: false });
    db.payouts.push({ id: id(), ownerId: 'didier', at: at(-15, 11), amount: 900000, method: 'virement', ref: 'EXEMPLE', by: 'Gérant démo' });
    { const h = db.bookings.find(b => b.vehicleId === 'hilux' && b.status === 'ongoing'); act(db, adm, 'fine', { vehicleId: 'hilux', at: at(-2, 11), kind: 'amende', amount: 10000, ref: 'EX-AM-1', place: 'Autoroute du Nord' }, { now, id }); act(db, adm, 'fine', { vehicleId: 'hilux', at: at(-2, 10), kind: 'peage', amount: 2500, ref: 'EX-PG-1', place: 'Péage d’Attinguié' }, { now, id }); }
    remind(db, now, id);
    db.log = db.log.slice(-12);
  }

  /* ---------- Reprise d'anciennes données ---------- */
  function migrate(db) {
    for (const k of ['fines', 'moves', 'ghosts', 'payouts', 'outbox', 'offers', 'done', 'homes', 'stays', 'cleans', 'homeOff', 'taxes', 'asks']) db[k] = db[k] || []; for (const k of ['track', 'sent', 'chats']) db[k] = db[k] || {};
    const s = db.settings, d = { needId: true, idDays: 30, ghostKm: 5, odoKm: 15, fineFee: 5000, netShare: 80, autoSend: true, ncc: '', fnePoint: '', fneEstab: '', fneTax: 'TVA', airportFee: 15000, packPct: 5, homeLateFee: 5000, taxGuest: false, homeTerms: HTERMS, trustTiers: [{ n: 1, pct: 10 }, { n: 3, pct: 30 }, { n: 6, pct: 50 }] };
    for (const k in d) if (!(k in s)) s[k] = d[k]; for (const k in MODULES) if (!(k in s.modules)) s.modules[k] = !['homes', 'pack'].includes(k);
    for (const v of db.vehicles) { if (!v.photos) v.photos = v.photo ? [v.photo] : []; if (!('ownerId' in v)) v.ownerId = ''; if (!('ownerPct' in v)) v.ownerPct = 0; } for (const u of db.users) if (u.lic && !u.lic.at) u.lic.at = nowIn(s.tz); return db;
  }
  const linked = db => Object.fromEntries(Object.entries(db.secrets || {}).filter(x => x[1]).map(x => [x[0], true]));
  const dfr = s => s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4), fr = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');
  const hfr = s => +s.slice(11, 13) + ' h' + (s.slice(14) === '00' ? '' : ' ' + s.slice(14));
  function dist(a, b) { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); }

  /* ---------- Confiance : seulement des baisses de caution, à partir de faits vérifiables ---------- */
  function trust(db, u) {
    const done = db.bookings.filter(b => b.userId === u.id && b.status === 'done' && !b.quote.driver).sort((a, b) => a.in.at < b.in.at ? -1 : 1); let n = 0, why = '';
    for (const b of done) { const bad = b.extras.some(x => x.k === 'dmg') ? 'dommage au retour' : b.extras.some(x => x.k === 'late') ? 'retour en retard' : balance(b) > 0 ? 'somme restée due' : ''; if (bad) { n = 0; why = bad; } else n++; }
    const tier = db.settings.trustTiers.filter(x => n >= x.n).sort((a, b) => b.pct - a.pct)[0]; return { n, pct: tier ? tier.pct : 0, why: n ? '' : why };
  }

  /* ---------- Propriétaires : la part porte sur la location, pas sur le chauffeur ni les options ---------- */
  function bookingShare(b) {
    if (!b.own || ['expired', 'pending'].includes(b.status)) return { gross: 0, mine: 0 };
    const L = b.quote.lines, own = L.filter(l => ['base', 'tier'].includes(l.k)).reduce((a, l) => a + l.amount, 0), other = L.filter(l => !['base', 'tier', 'promo', 'points', 'round'].includes(l.k)).reduce((a, l) => a + l.amount, 0), r = own / Math.max(1, own + other);
    const X = k => b.extras.filter(x => k.includes(x.k)).reduce((a, x) => a + x.amount, 0), rent = b.status === 'cancelled' ? (b.fee || 0) * r : b.total * r + X(['ext']) * r + X(['km', 'late']), dmg = b.status === 'cancelled' ? 0 : X(['dmg']);
    const owed = b.status === 'cancelled' ? b.fee || 0 : due(b) - X(['fine']), k = owed > 0 ? Math.min(1, Math.max(0, paid(b)) / owed) : 0;          // seul l'argent encaissé compte ; une amende impayée ne réduit pas la part
    return { gross: Math.round((rent + dmg) * k), mine: Math.round((rent * b.own.pct / 100 + dmg) * k) };
  }
  function ownerReport(db, oid) {
    const vs = db.vehicles.filter(v => v.ownerId === oid), ids = vs.map(v => v.id), has = x => ids.includes(x.vehicleId);
    const hs = db.homes.filter(h => h.ownerId === oid), hids = hs.map(h => h.id);
    const rentals = [...db.bookings, ...db.stays].filter(b => b.own && b.own.id === oid && !['expired', 'pending'].includes(b.status)).map(b => ({ id: b.id, ref: b.ref, vehicleId: b.vehicleId || '', homeId: b.homeId || '', nights: b.homeId ? b.quote.nights : 0, from: b.from, to: b.to, status: b.status, pct: b.own.pct, km: b.vehicleId && b.in && b.out ? b.in.km - b.out.km : null, ...bookingShare(b) })).sort((a, b) => a.from < b.from ? 1 : -1);
    const costs = [...db.maint.filter(m => has(m) && m.status === 'done' && m.cost).map(m => ({ id: m.id, vehicleId: m.vehicleId, date: m.from, label: m.type, note: m.note, amount: m.cost, photo: m.photo || '' })), ...db.expenses.filter(e => has(e) || hids.includes(e.homeId)).map(e => ({ id: e.id, vehicleId: e.vehicleId, homeId: e.homeId || '', date: e.date, label: e.label, note: '', amount: e.amount, photo: e.photo || '' }))].sort((a, b) => a.date < b.date ? 1 : -1);
    const ghosts = db.settings.modules.ghost ? db.ghosts.filter(g => has(g) && seen(db, g)).sort((a, b) => a.to < b.to ? 1 : -1) : [], moves = db.moves.filter(has).sort((a, b) => a.from < b.from ? 1 : -1), payouts = db.payouts.filter(x => x.ownerId === oid).reverse();
    const sum = (a, k) => a.reduce((n, x) => n + x[k], 0), earned = sum(rentals, 'mine'), cost = sum(costs, 'amount'), out = sum(payouts, 'amount');
    return { homes: hs.map(h => ({ ...pick(h, HPUB), ownerPct: h.ownerPct, active: h.active, stays: db.stays.filter(b => b.homeId === h.id && !['cancelled', 'expired'].includes(b.status)).map(b => ({ from: b.from, to: b.to, status: b.status })), off: db.homeOff.filter(x => x.homeId === h.id) })), vehicles: vs.map(v => ({ id: v.id, brand: v.brand, model: v.model, plate: v.plate, body: v.body, color: v.color, photo: v.photo, km: v.km, oil: v.oil, docs: v.docs, gps: v.gps, ownerPct: v.ownerPct, active: v.active, kmRent: rentals.filter(r => r.vehicleId === v.id).reduce((a, r) => a + (r.km || 0), 0), kmMove: moves.filter(m => m.vehicleId === v.id).reduce((a, m) => a + m.km, 0), kmGhost: ghosts.filter(g => g.vehicleId === v.id && g.status !== 'ok').reduce((a, g) => a + g.km, 0) })), rentals, costs, ghosts, moves, payouts, earned, cost, paid: out, balance: earned - cost - out };
  }

  /* ---------- Locations cachées : GPS d'un côté, compteur de l'autre ---------- */
  const seen = (db, g) => g.kind === 'compteur' || g.km >= db.settings.ghostKm;
  function gpsPoint(db, vid, p, at, id) {
    const v = by(db.vehicles, vid), prev = v.gps; if (prev && at < prev.at) return; v.gps = { lat: p.lat, lng: p.lng, speed: p.speed, at }; const T = db.track[vid] = db.track[vid] || []; T.push([at, +p.lat.toFixed(5), +p.lng.toFixed(5), p.speed]); if (T.length > 500) T.splice(0, 100);
    if (!db.settings.modules.ghost || !prev) return; const d = dist(prev, p); if (d < .1) return;                     // tremblement du signal
    if (db.bookings.some(b => b.vehicleId === vid && b.status === 'ongoing') || db.bookings.some(b => b.vehicleId === vid && b.in && b.out.at <= prev.at && b.in.at >= at)) return;
    if (db.moves.some(m => m.vehicleId === vid && m.from <= at && m.to >= prev.at)) return;
    let g = db.ghosts.find(x => x.vehicleId === vid && x.kind === 'gps' && x.status === 'open' && t(at) - t(x.to) < 3 * H); if (!g) { g = { id, kind: 'gps', vehicleId: vid, from: prev.at, to: at, km: 0, status: 'open', why: '', found: at }; db.ghosts.push(g); } g.km = Math.round((g.km + d) * 10) / 10; g.to = at;
  }
  function odo(db, v, km, now, id, who) {
    const last = db.bookings.filter(b => b.vehicleId === v.id && b.in).map(b => b.in.at).sort().pop() || '', known = db.moves.filter(m => m.vehicleId === v.id && m.from >= last && m.from <= now).reduce((a, m) => a + m.km, 0), gps = db.ghosts.filter(g => g.vehicleId === v.id && g.kind === 'gps' && g.from >= last).reduce((a, g) => a + g.km, 0), gap = km - v.km - known - gps;
    if (db.settings.modules.ghost && gap > db.settings.odoKm) db.ghosts.push({ id, kind: 'compteur', vehicleId: v.id, from: last || now, to: now, km: Math.round(gap), status: 'open', why: '', found: now, by: who });
  }

  /* ---------- Rappels ---------- */
  function remind(db, now, id) {
    const s = db.settings, out = []; if (!s.modules.reminders) return out; const h = +now.slice(11, 13), calm = h < 7 || h >= 21;
    for (const o of db.outbox) if (o.status === 'todo' && t(now) - t(o.at) > 36 * H) o.status = 'old';
    const add = (key, u, tpl, vars, text, bookingId = '') => { if (db.sent[key] || !u.phone) return; db.sent[key] = now; const o = { id: id(), at: now, to: u.phone, name: u.name, tpl, vars, text: `${s.company} : ${text}`, status: 'todo', tries: 0, bookingId }; db.outbox.push(o); out.push(o); };
    for (const b of db.bookings) {
      const v = by(db.vehicles, b.vehicleId), n = `${v.brand} ${v.model}`, a = (by(db.agencies, b.fromAg) || {}).name, z = (by(db.agencies, b.toAg) || {}).name, till = (t(b.from) - t(now)) / H, end = (t(b.to) - t(now)) / H, w = b.who;
      if (b.status === 'ongoing' && end < -.5) add(`late:${b.id}:${b.to}`, w, 'loc_retard', [w.name, n, dfr(b.to) + ' à ' + hfr(b.to)], `bonjour ${w.name}, le retour du ${n} était prévu le ${dfr(b.to)} à ${hfr(b.to)}. Répondez-nous pour prolonger ou convenir d’une heure.`, b.id);
      if (calm) continue;
      if (b.status === 'confirmed' && till > 0 && till <= 24) add(`dep:${b.id}:${b.from}`, w, 'loc_depart', [w.name, n, dfr(b.from) + ' à ' + hfr(b.from), a, b.ref], `bonjour ${w.name}, votre ${n} vous attend le ${dfr(b.from)} à ${hfr(b.from)}, ${a}. Référence ${b.ref}.${b.quote.driver ? '' : ' Apportez votre permis.'}`, b.id);
      if (b.status === 'ongoing' && end > 0 && end <= 12) add(`ret:${b.id}:${b.to}`, w, 'loc_retour', [w.name, n, dfr(b.to) + ' à ' + hfr(b.to), z], `bonjour ${w.name}, le retour du ${n} est prévu le ${dfr(b.to)} à ${hfr(b.to)}, ${z}. Pensez au plein.`, b.id);
      if (b.status === 'pending' && !b.payments.length && t(now) - t(b.at) > 2 * H) add(`pay:${b.id}`, w, 'loc_acompte', [w.name, fr(b.quote.down), n, b.ref], `bonjour ${w.name}, il manque l’acompte de ${fr(b.quote.down)} F pour garder votre ${n}. Référence ${b.ref}.`, b.id);
      if (b.status === 'done' && balance(b) > 0 && t(now) - t(b.in.at) > D) add(`due:${b.id}:${balance(b)}`, w, 'loc_solde', [w.name, fr(balance(b)), b.ref], `bonjour ${w.name}, il reste ${fr(balance(b))} F à régler sur la location ${b.ref}.`, b.id);
    }
    if (s.modules.homes && !calm) for (const b of db.stays) {
      const h = by(db.homes, b.homeId), w = b.who, till = (t(b.from) - t(now)) / H, end = (t(b.to) - t(now)) / H;
      if (b.status === 'confirmed' && till > 0 && till <= 24) add(`sin:${b.id}:${b.from}`, w, 'sej_arrivee', [w.name, h.name, dfr(b.from) + ' à ' + hfr(b.from), h.area, b.ref], `bonjour ${w.name}, ${h.name} (${h.area}) vous attend le ${dfr(b.from)} dès ${hfr(b.from)}. Référence ${b.ref}. L’adresse complète est dans votre espace.`, b.id);
      if (b.status === 'ongoing' && end > 0 && end <= 18) add(`sout:${b.id}:${b.to}`, w, 'sej_depart', [w.name, h.name, dfr(b.to) + ' à ' + hfr(b.to)], `bonjour ${w.name}, votre séjour à ${h.name} se termine le ${dfr(b.to)} à ${hfr(b.to)}. Bon retour.`, b.id);
      if (b.status === 'pending' && !b.payments.length && t(now) - t(b.at) > 2 * H) add(`pay:${b.id}`, w, 'loc_acompte', [w.name, fr(b.quote.down), h.name, b.ref], `bonjour ${w.name}, il manque l’acompte de ${fr(b.quote.down)} F pour garder ${h.name}. Référence ${b.ref}.`, b.id);
      if (b.status === 'done' && balance(b) > 0 && t(now) - t(b.out.at) > D) add(`due:${b.id}:${balance(b)}`, w, 'loc_solde', [w.name, fr(balance(b)), b.ref], `bonjour ${w.name}, il reste ${fr(balance(b))} F à régler sur le séjour ${b.ref}.`, b.id);
    }
    if (s.modules.owners && s.modules.ghost) for (const g of db.ghosts) if (g.status === 'open' && seen(db, g)) { const v = by(db.vehicles, g.vehicleId), o = by(db.users, v.ownerId); if (o) add(`ghost:${g.id}`, o, 'loc_mouvement', [o.name, `${v.brand} ${v.model}`, String(Math.round(g.km))], `bonjour ${o.name}, votre ${v.brand} ${v.model} a parcouru ${Math.round(g.km)} km sans contrat de location. Le détail est dans votre espace.`); }
    if (db.outbox.length > 1500) db.outbox.splice(0, 500); return out;
  }

  /* ---------- Comprendre une demande en langage courant ---------- */
  const NUM = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, vingt: 20, trente: 30 };
  const MON = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'], WD = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const NOACC = c => c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const CITY = ['Bouaké', 'Yamoussoukro', 'San Pedro', 'Korhogo', 'Daloa', 'Man', 'Gagnoa', 'Abengourou', 'Grand Bassam', 'Assinie', 'Odienné', 'Bondoukou', 'Divo', 'Soubré', 'Ferkessédougou', 'Aboisso', 'Adzopé', 'Dabou', 'Jacqueville', 'Sassandra', 'Grand Béréby', 'Tiassalé', 'Toumodi', 'Dimbokro', 'Séguéla', 'Duékoué', 'Guiglo'];
  function parse(text, db, now) {
    let s = ' ' + str(text, 600).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9/ .:]/g, ' ').replace(/quatre (x|fois|par) quatre|4 ?(x|\*) ?4|quat ?quat|quatre quatre/g, 'suvquatre').replace(/pick ?up/g, 'pickup').replace(/week ?ends?/g, 'weekend').replace(/apres demain/g, 'apresdemain').replace(/aujourd hui/g, 'aujourdhui') + ' ';
    s = s.replace(/(\d) (?=\d{3}\b)/g, '$1').replace(/\b(\d+) ?(mille|k)\b/g, (m, n) => n + '000').replace(/\b([a-z]+)\b/g, w => Object.hasOwn(NUM, w) && !['un', 'une'].includes(w) ? NUM[w] : w).replace(/\bune? (?=(jour|semaine|mois|nuit))/g, '1 ').replace(/\s+/g, ' ');
    const q = {}, td = day(now), add = (d, n) => day(iso(t(d) + n * D)), wk = (i, from) => { const c = new Date(t(from)).getUTCDay(); return add(from, (i - c + 7) % 7 || 7); }, y = +now.slice(0, 4);
    const md = (d, m, from) => { const f = Y => `${Y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const x = f(y); if (!isD(x) || day(iso(t(x))) !== x) return ''; return x < from ? f(y + 1) : x; };
    const m = MON.join('|'), w = WD.join('|'); let x, a = '', b = '';
    if (x = s.match(new RegExp(`\\bdu (?:${w})? ?(\\d{1,2})(?:er)? ?(${m})? (?:au|a) (?:${w})? ?(\\d{1,2})(?:er)? (${m})`))) { const mo = MON.indexOf(x[4]) + 1; b = md(+x[3], mo, td); const ma = x[2] ? MON.indexOf(x[2]) + 1 : +x[1] > +x[3] ? (mo + 10) % 12 + 1 : mo; a = md(+x[1], ma, td); if (a && b && b <= a) b = md(+x[3], mo, a); }
    else if (x = s.match(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})? (?:au|a|jusqu au) (\d{1,2})\/(\d{1,2})/)) { a = md(+x[1], +x[2], td); b = md(+x[3], +x[4], a || td); }
    else {
      if (/\baujourdhui\b|\bce soir\b|\bmaintenant\b/.test(s)) a = td; else if (/\bapresdemain\b/.test(s)) a = add(td, 2); else if (/\bdemain\b/.test(s)) a = add(td, 1); else if (x = s.match(new RegExp(`\\b(\\d{1,2})(?:er)? (${m})`))) a = md(+x[1], MON.indexOf(x[2]) + 1, td); else if (x = s.match(/\b(\d{1,2})\/(\d{1,2})\b/)) a = md(+x[1], +x[2], td); else if (/\bweekend\b/.test(s)) { a = new Date(t(td)).getUTCDay() === 6 ? td : wk(6, td); b = add(a, 2); }
      const ds = [...s.matchAll(new RegExp(`\\b(${w})\\b`, 'g'))].map(z => WD.indexOf(z[1])); if (!a && ds.length) { a = wk(ds[0], td); if (ds[1] !== undefined) b = wk(ds[1], a); } else if (a && !b && ds.length && /\b(jusqu|au|a) (au |a )?(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)/.test(s)) b = wk(ds[ds.length - 1], a);
    }
    if (x = s.match(/\b(\d{1,3}) (jour|semaine|mois|nuit)/)) { q.days = +x[1] * { jour: 1, nuit: 1, semaine: 7, mois: 30 }[x[2]]; if (a && !(b && /weekend/.test(s) === false)) b = add(a, q.days); }
    const hr = s.match(/\b(?:a|vers|des) (\d{1,2}) ?(?:h|heures?)\b ?(\d{2})?/), T = hr && +hr[1] < 24 ? `T${String(hr[1]).padStart(2, '0')}:${hr[2] || '00'}` : 'T09:00'; if (a) q.from = a + T; if (b) q.to = b + T;
    if (q.from && q.from < now) q.from = iso(Math.ceil((t(now) + H) / H) * H);
    for (const [r, k] of [[/suvquatre|tout terrain/, 'quatre'], [/\bsuv\b/, 'suv'], [/pickup|benne/, 'pickup'], [/minibus|\bcar\b|\bbus\b|minicar/, 'minibus'], [/fourgon|utilitaire|camion|demenage/, 'van'], [/berline/, 'sedan'], [/citadine|petite voiture/, 'city']]) if (r.test(s)) { q.body = k; break; }
    const v = db.vehicles.find(c => s.includes(' ' + c.model.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' ').pop() + ' ')); if (v) q.model = v.model;
    if (x = s.match(/\b(\d{1,2}) (?:personnes?|places?|passagers?|voyageurs?|adultes?)|\b(?:nous sommes|on est|on sera) (\d{1,2})/)) q.pax = +(x[1] || x[2]);
    if (/(avec|et|1|un) chauffeur/.test(s) && !/sans chauffeur/.test(s)) q.driver = true;
    if (x = CITY.find(c => new RegExp(`\\b(?:a|vers|pour|aller|sur|de) ${NOACC(c)}\\b`).test(s))) { q.city = x; q.outside = true; q.road = 'route'; } if (/\bpiste|brousse|chantier|village|campement/.test(s)) q.road = 'piste';
    if (x = s.match(/(?:budget|moins de|maximum|max|pas plus de|jusqu a) (?:de |a )?(\d{4,7})/)) q.budget = +x[1]; return q;
  }
  const BN = { quatre: '4x4', suv: 'SUV', pickup: 'pick-up', minibus: 'minibus', van: 'fourgon', sedan: 'berline', city: 'citadine' };
  /* free(vehicleId, from, to) dit si le véhicule est libre : le site connaît les périodes prises, le serveur les réservations. */
  function understand(db, text, now, free, prev) {
    const q = { ...(prev || {}), ...parse(text, db, now) }; if (q.from && !q.to && q.days) q.to = iso(t(q.from) + q.days * D);
    const got = [q.model || (q.body && BN[q.body]), q.pax && `${q.pax} personnes`, q.driver && 'avec chauffeur', q.from && `départ le ${dfr(q.from)} à ${hfr(q.from)}`, q.to && `retour le ${dfr(q.to)}`, q.city && `trajet vers ${q.city}`, q.budget && `${fr(q.budget)} F par jour au plus`].filter(Boolean);
    if (!q.from || !q.to || q.to <= q.from) return { q, got, offers: [], ask: got.length ? (q.from ? 'Jusqu’à quel jour, ou pour combien de jours ?' : 'À quelles dates ?') : 'Quel véhicule cherchez-vous, et à quelles dates ?' };
    let c = db.vehicles.filter(v => v.active && v.seats >= (q.pax || 1) && free(v.id, q.from, q.to)); const all = c, want = v => q.model ? v.model === q.model : q.body ? v.body === q.body : true; c = c.filter(want); const alt = !c.length && all.length; if (alt) c = all.filter(v => !q.body || !['van'].includes(v.body));
    const order = advise({ ...db, vehicles: c }, { pax: q.pax || 1, bags: 0, road: q.road || 'route', budget: q.budget || 0 }, now), A = db.agencies[0].id;
    const offers = order.map(o => { const v = by(db.vehicles, o.id), Q = { vehicleId: v.id, from: q.from, to: q.to, fromAg: v.agency || A, toAg: v.agency || A, options: [], prot: 'base', driver: !!q.driver, outside: !!q.outside }; return { v, q: Q, quote: quote({ ...db, bookings: [], promos: [] }, Q, now, null) }; });
    return { q, got, offers, alt, ask: offers.length ? '' : 'Aucun véhicule libre à ces dates. Voulez-vous essayer d’autres dates ?' };
  }
  function talk(db, phone, text, now, id, base) {                                     // conversation WhatsApp
    const c = db.chats[phone], prev = c && t(now) - t(c.at) < 2 * H ? c.q : null, r = understand(db, text, now, (v, a, b) => isFree(db, v, a, b, now), prev); db.chats[phone] = { at: now, q: r.offers.length ? null : r.q };
    for (const k in db.chats) if (t(now) - t(db.chats[k].at) > D) delete db.chats[k]; db.offers = db.offers.filter(o => t(now) - t(o.at) < 3 * D);
    if (!r.offers.length) return (r.got.length ? `J’ai noté : ${r.got.join(', ')}.\n` : `Bonjour, ici ${db.settings.company}.\n`) + r.ask;
    return `J’ai noté : ${r.got.join(', ')}.\n${r.alt ? 'Ce modèle n’est pas libre, voici le plus proche :\n' : ''}` + r.offers.map((o, i) => { const k = id(); db.offers.push({ id: k, at: now, q: o.q }); return `${i + 1}. ${o.v.brand} ${o.v.model}, ${fr(o.quote.total)} F au total${o.quote.driver ? ' avec chauffeur' : ''}\n${base}#offre-${k}`; }).join('\n') + '\nTouchez un lien pour réserver et payer.';
  }

  /* ---------- Facture normalisée électronique (DGI, Côte d'Ivoire) ---------- */
  function invoice(db, b, x) {
    const s = db.settings, v = by(db.vehicles, b.vehicleId), hm = by(db.homes, b.homeId), tax = b.homeId ? taxOf(b) : 0, T = { B2B: 1, B2C: 1, B2F: 1, B2G: 1 }[x.template] ? x.template : 'B2C', rate = { TVA: .18, TVAB: .09, TVAC: 0, TVAD: 0 }[s.fneTax], ht = n => Math.round(n / (1 + rate) * 100) / 100;
    if (!s.fnePoint || !s.fneEstab) fail('Renseignez l’établissement et le point de vente dans Réglages.'); let phone = str(x.phone, 30).replace(/\D/g, ''); if (T !== 'B2F') { phone = phone.replace(/^(00)?225(?=\d{10}$)/, ''); if (!/^(01|05|07|21|25|27)\d{8}$/.test(phone)) fail('Le téléphone doit compter 10 chiffres et commencer par 01, 05, 07, 21, 25 ou 27.'); }
    const email = str(x.email, 120); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Indiquez l’e-mail du client.'); const ncc = str(x.ncc, 12).toUpperCase().replace(/\s/g, ''); if (T === 'B2B' && !/^\d{7}[A-Z]$/.test(ncc)) fail('Le numéro de compte contribuable compte 7 chiffres et une lettre.'); if (!str(x.name)) fail('Indiquez le nom du client.');
    const low = b.extras.filter(e => e.amount < 0).reduce((a, e) => a + e.amount, 0), items = [{ taxes: [s.fneTax], reference: b.ref, description: `${hm ? 'Séjour ' + hm.name : `Location ${v.brand} ${v.model}`}, du ${dfr(b.from)} au ${dfr(b.to)}`, quantity: 1, amount: ht(b.total + low - (b.homeId ? b.quote.tax : 0)) }, ...b.extras.filter(e => e.amount > 0 && !['fine', 'dmg', 'tax'].includes(e.k)).map(e => ({ taxes: [s.fneTax], reference: b.ref, description: e.label, quantity: 1, amount: ht(e.amount) }))];
    if (items[0].amount <= 0) fail('Le montant à facturer doit être positif.'); const pm = (b.payments.find(p => p.status === 'ok' && p.kind === 'loc') || {}).method, cur = T === 'B2F' && ['EUR', 'USD', 'GBP', 'CAD', 'CHF'].includes(x.currency) ? x.currency : '';
    if (T === 'B2F' && (!cur || !(+x.rate > 0))) fail('Indiquez la devise et le taux de change.');
    return { invoiceType: 'sale', paymentMethod: { cash: 'cash', card: 'card', virement: 'transfer' }[pm] || (pm ? 'mobile-money' : 'deferred'), template: T, isRne: false, ...(T === 'B2B' ? { clientNcc: ncc } : {}), clientCompanyName: str(x.name, 80), clientPhone: phone, clientEmail: email, pointOfSale: s.fnePoint, establishment: s.fneEstab, commercialMessage: '', footer: '', foreignCurrency: cur, foreignCurrencyRate: cur ? +x.rate : 0, items };
  }

  /* ---------- Réseau de secours : fonctionne sur plusieurs loueurs (get(slug) rend la base d'un loueur) ---------- */
  const Reseau = {
    search(slugs, get, slug, bid, now) {
      const db = get(slug), b = by(db.bookings, bid); if (!b || !['confirmed', 'ongoing'].includes(b.status)) fail('Le secours concerne une location confirmée ou en cours.'); const v = by(db.vehicles, b.vehicleId), from = iso(Math.max(Math.ceil((t(now) + H) / H) * H, t(b.from))), to = b.to > from ? b.to : iso(t(from) + D), out = [];
      for (const k of slugs) if (k !== slug) { const o = get(k); if (!o || !o.settings.modules.network) continue; for (const c of o.vehicles) if (c.active && c.seats >= Math.min(v.seats, 5) && (!['quatre', 'pickup', 'minibus', 'van'].includes(v.body) || c.body === v.body || (v.body === 'quatre' && c.body === 'suv')) && isFree(o, c.id, from, to, now)) { const q = quote(o, { vehicleId: c.id, from, to, fromAg: c.agency, toAg: c.agency, options: [], prot: 'base', driver: b.quote.driver }, now, null); out.push({ slug: k, company: o.settings.company, vehicleId: c.id, brand: c.brand, model: c.model, body: c.body, color: c.color, seats: c.seats, place: (by(o.agencies, c.agency) || {}).name, from, to, total: q.total, amount: Math.round(q.total * db.settings.netShare / 100 / 5) * 5 }); } }
      return out.sort((x, y) => (y.body === v.body) - (x.body === v.body) || x.amount - y.amount).slice(0, 8);
    },
    ask(P, slugs, get, slug, bid, pick, now, id) { const o = Reseau.search(slugs, get, slug, bid, now).find(x => x.slug === pick.slug && x.vehicleId === pick.vehicleId); if (!o) fail('Ce véhicule vient d’être pris. Relancez la recherche.'); const b = by(get(slug).bookings, bid); if (P.requests.some(r => r.a === slug && r.bookingId === bid && r.status === 'wait')) fail('Une demande est déjà en attente pour cette location.'); const r = { id, at: now, a: slug, aName: get(slug).settings.company, b: o.slug, bName: o.company, bookingId: bid, ref: b.ref, vehicleId: o.vehicleId, label: `${o.brand} ${o.model}`, place: o.place, from: o.from, to: o.to, total: o.total, amount: o.amount, driver: b.quote.driver, status: 'wait' }; P.requests.push(r); if (P.requests.length > 3000) P.requests.splice(0, 500); return r; },
    reply(P, get, slug, rid, ok, now, id) {
      const r = by(P.requests, rid); if (!r || r.b !== slug || r.status !== 'wait') fail('Demande déjà traitée.'); if (!ok) { r.status = 'no'; return r; } const A = get(r.a), B = get(r.b), b = by(A.bookings, r.bookingId); if (!b || !['confirmed', 'ongoing'].includes(b.status)) { r.status = 'no'; fail('La location d’origine est terminée.'); } if (!isFree(B, r.vehicleId, r.from, r.to, now)) fail('Ce véhicule n’est plus libre.');
      const c = by(B.vehicles, r.vehicleId), u = { id: id(), role: 'client', name: b.who.name, phone: b.who.phone, email: '', birth: b.who.birth || '', points: 0, at: now, lic: null, src: r.aName }; B.users.push(u);
      const res = act(B, { id: 'reseau', role: 'agent', name: 'Réseau, ' + r.aName }, 'book', { userId: u.id, who: { name: u.name, phone: u.phone, birth: u.birth || '1980-01-01' }, q: { vehicleId: c.id, from: r.from, to: r.to, fromAg: c.agency, toAg: c.agency, options: [], prot: 'base', driver: r.driver } }, { now, id }), nb = by(B.bookings, res.id);
      nb.extras.push({ label: `Commission de ${r.aName}`, amount: r.amount - r.total }); nb.notes = `Secours pour ${r.aName}, location ${r.ref}. Réglé par ${r.aName}, ne rien demander au client.`; nb.net = r.id;
      A.expenses.push({ id: id(), label: `Véhicule de secours, ${r.bName}, ${b.ref}`, date: day(now), amount: r.amount, vehicleId: '', photo: '' }); b.rescue = { company: r.bName, label: r.label, plate: c.plate, place: r.place, from: r.from, phone: B.settings.phone }; b.messages.push({ at: now, by: r.aName, role: 'staff', text: `Un véhicule de secours vous attend : ${r.label}, ${c.plate}, chez ${r.bName}, ${r.place}. Vous n’avez rien à payer en plus.` }); r.status = 'ok'; r.newRef = nb.ref; return r;
    }
  };


  /* ---------- Résidences meublées ----------
     Un séjour (stay) a la même forme qu'une location : devis, paiements, caution, signature, messages.
     Les règles communes (payer, annuler, confirmer, signer) servent donc aux deux. */
  const HTYPES = { studio: 'Studio', p2: 'Deux pièces', p3: 'Trois pièces', p4: 'Quatre pièces et plus', villa: 'Villa' };
  const ZTAX = { abidjan: ['Commune du district d’Abidjan', 1000], grande: ['Commune de plus de 20 000 habitants', 1000], petite: ['Commune de 20 000 habitants ou moins', 500], yakro: ['District de Yamoussoukro', 500], hors: ['Hors commune', 300] };   // annexe fiscale 2026
  const HPUB = ['id', 'name', 'type', 'area', 'zone', 'guests', 'beds', 'baths', 'night', 'week', 'month', 'cleanFee', 'deposit', 'minNights', 'inHour', 'outHour', 'features', 'photos', 'hue', 'active'];
  const HTERMS = 'Chaque occupant présente une pièce d’identité à l’arrivée. Le nombre d’occupants déclaré ne peut pas être dépassé. Les fêtes et la sous-location sont interdites. Le logement est rendu à l’heure prévue, avec son équipement complet. Les objets manquants ou abîmés sont facturés au prix de l’inventaire. La taxe communale de nuitée est à la charge du client.';
  const taxOf = b => (b.quote.tax || 0) + b.extras.filter(x => x.k === 'tax').reduce((a, x) => a + x.amount, 0);
  const homeBusy = (db, hid, except) => [...db.stays.filter(b => b.homeId === hid && b.id !== except && LIVE.includes(b.status)).map(b => [day(b.from), day(b.to)]), ...db.homeOff.filter(x => x.homeId === hid).map(x => [x.from, x.to])];
  const homeFree = (db, hid, from, to, except) => !clash(db.homeBusy && !db.stays ? db.homeBusy[hid] || [] : homeBusy(db, hid, except), from, to);   // le jour du départ se reloue le soir même
  function homeQuote(db, q, now) {
    const s = db.settings, h = by(db.homes, q.homeId); if (!h || !h.active) fail('Cette résidence n’est plus proposée.'); if (!isD(q.from) || !isD(q.to) || q.to <= q.from) fail('Choisissez les dates d’arrivée et de départ.');
    const n = Math.round((t(q.to) - t(q.from)) / D), g = int(q.guests || 1, 1, 99); if (n > 365) fail('Le séjour ne peut pas dépasser un an.'); if (n < h.minNights) fail(`Le séjour minimum est de ${h.minNights} nuits.`); if (g > h.guests) fail(`Cette résidence accueille ${h.guests} personnes au plus.`);
    let nights = 0; for (let i = 0; i < n; i++) { const d = day(iso(t(q.from) + i * D)), ps = db.seasons.filter(x => d >= x.from && d <= x.to).map(x => x.pct); nights += h.night * (1 + (ps.length ? Math.max(...ps) : 0) / 100); }
    const flat = nights / n, W = h.week || h.night * 7, M = h.month || Infinity, small = k => { const w = Math.floor(k / 7), r = k % 7; return Math.min(w * W + Math.min(r * flat, h.week ? W : Infinity), k * flat); };
    const long = Math.min(small(n), isFinite(M) ? Math.floor(n / 30) * M + Math.min(small(n % 30), M) : Infinity), base = Math.round(nights), L = [{ k: 'base', label: `Séjour, ${n} nuit${n > 1 ? 's' : ''}`, amount: base }];
    if (Math.round(long) < base) L.push({ k: 'tier', label: n >= 30 ? 'Tarif au mois' : 'Tarif à la semaine', amount: Math.round(long) - base });
    if (h.cleanFee) L.push({ k: 'clean', label: 'Ménage', amount: h.cleanFee }); if (q.airport) L.push({ k: 'airport', label: 'Accueil à l’aéroport avec chauffeur', amount: s.airportFee });
    const sub = L.reduce((a, l) => a + l.amount, 0), rnd = Math.round(sub / 5) * 5; if (rnd !== sub) L.push({ k: 'round', label: 'Arrondi', amount: rnd - sub });
    const unit = ZTAX[h.zone][1], tax = unit * n * (s.taxGuest ? g : 1); L.push({ k: 'tax', label: `Taxe communale de nuitée, ${n} × ${unit} F${s.taxGuest && g > 1 ? ` × ${g} personnes` : ''}`, amount: tax });
    const total = rnd + tax; return { nights: n, guests: g, lines: L, total, tax, deposit: h.deposit, down: Math.ceil(total * s.downPct / 100 / 5) * 5, driver: false };
  }
  function homeAlerts(db, now, A) {
    const td = day(now), tm = day(iso(t(td) + D));
    for (const b of db.stays) {
      const h = by(db.homes, b.homeId), n = `${b.ref} (${h.name})`, g = 's:' + b.id; if (b.status === 'ongoing' && b.to < now) A(3, `Départ dépassé : ${n}, ${b.who.name}`, g); if (b.status === 'pending' && !b.payments.some(p => p.status === 'declared')) A(2, `À confirmer : ${n}`, g); if (b.payments.some(p => p.status === 'declared')) A(2, `Paiement à vérifier : ${n}`, g);
      if (b.status === 'confirmed' && day(b.from) <= tm) { if (b.reg.length < b.quote.guests) A(2, `Registre incomplet avant l’arrivée : ${n}`, g); if (db.cleans.some(c => c.homeId === h.id && c.status === 'todo')) A(3, `Ménage à finir avant l’arrivée : ${n}`, 'logis'); }
      if (b.status === 'done' && b.dep.status === 'held') A(1, `Caution à rendre : ${n}`, g); if (b.messages.length && b.messages[b.messages.length - 1].role === 'client') A(1, `Message sans réponse : ${n}`, g);
    }
    for (const x of taxMonths(db)) if (x.due && !x.paid && x.m < td.slice(0, 7)) A(td > x.limit ? 3 : 2, `Taxe de nuitée, ${x.commune}, ${x.m.slice(5)}/${x.m.slice(0, 4)} : ${fr(x.due)} F à reverser au plus tard le ${dfr(x.limit)}`, 'registre');
  }
  /* Taxe encaissée, par mois et par commune : elle se reverse au trésorier municipal au plus tard le 15 du mois suivant l'encaissement. */
  function taxMonths(db) {
    const M = {}; for (const b of db.stays) if (['confirmed', 'ongoing', 'done'].includes(b.status) && balance(b) <= 0) { const x = taxOf(b), last = b.payments.filter(p => p.status === 'ok' && p.kind === 'loc').map(p => p.at).sort().pop(), c = by(db.homes, b.homeId).commune; if (!x || !last) continue; const m = last.slice(0, 7), k = m + c; M[k] = M[k] || { m, commune: c, due: 0, nights: 0 }; M[k].due += x; M[k].nights += b.quote.nights; }
    return Object.values(M).map(x => { const d = new Date(t(x.m + '-01')); d.setUTCMonth(d.getUTCMonth() + 1); const y = db.taxes.find(z => z.m === x.m && z.commune === x.commune); return { ...x, limit: day(iso(+d)).slice(0, 8) + '15', paid: !!y && y.amount >= x.due, ref: y ? y.ref : '' }; }).sort((a, b) => a.m < b.m ? 1 : a.m > b.m ? -1 : a.commune < b.commune ? -1 : 1);
  }
  const Sejour = {
    stay({ db, me, p, now, s, staff, log, need, ctx, act }) {
      need(s.modules.homes, 'Les résidences ne sont pas activées.'); need(me && me.role !== 'owner', me ? 'Un compte propriétaire ne réserve pas.' : 'Connectez-vous pour réserver.'); let u = me; if (staff) { u = by(db.users, p.userId); need(u && u.role === 'client', 'Choisissez un client.'); } need(!u.blocked, 'Ce compte ne peut pas réserver. Contactez l’agence.');
      const q = p.q || {}, Q = homeQuote(db, q, now), h = by(db.homes, q.homeId), w = p.who || {}, who = { name: str(w.name, 80), phone: str(w.phone, 30), email: str(w.email, 120), birth: str(w.birth, 10), flight: str(w.flight, 30), org: str(w.org, 80), ncc: str(w.ncc, 12).toUpperCase().replace(/\s/g, '') };
      need(q.from >= day(now), 'La date d’arrivée est déjà passée.'); need(homeFree(db, h.id, q.from, q.to), 'Cette résidence vient d’être réservée sur ces dates.'); need(who.name && who.phone.replace(/\D/g, '').length >= 8, 'Indiquez le nom et un téléphone valable.'); need(!q.airport || who.flight || staff, 'Indiquez votre numéro de vol pour l’accueil à l’aéroport.'); need(p.terms || staff, 'Acceptez les conditions du séjour.');
      const from = `${q.from}T${h.inHour}`, to = `${q.to}T${h.outHour}`; let car = null;
      if (p.car && p.car.vehicleId) { need(s.modules.pack && s.modules.cars, 'L’offre résidence et voiture n’est pas active.'); const A = p.car.fromAg || db.agencies[0].id, r = act(db, me, 'book', { userId: u.id, who, terms: true, q: { vehicleId: p.car.vehicleId, from, to, fromAg: A, toAg: A, options: [], prot: 'base', driver: !!p.car.driver } }, ctx); car = by(db.bookings, r.id); }   // la voiture refuse d'abord : rien n'est créé à moitié
      const b = { id: ctx.id(), ref: 'R' + String(++db.seq).padStart(5, '0'), userId: u.id, homeId: h.id, from, to, at: now, status: staff ? 'confirmed' : 'pending', who, quote: Q, total: Q.total, extras: [], payments: [], dep: { amount: Q.deposit, status: 'none', kept: 0 }, reg: [], messages: [], in: null, out: null, sign: '', notes: '', airport: !!q.airport, own: h.ownerId ? { id: h.ownerId, pct: h.ownerPct } : null, pack: car ? car.id : '' };
      if (car) { car.pack = b.id; const cut = Math.round(car.total * s.packPct / 100 / 5) * 5; if (cut) { car.quote.lines.push({ k: 'promo', label: `Offre résidence et voiture (${s.packPct} %)`, amount: -cut }); car.quote.total = car.total -= cut; car.quote.down = Math.ceil(car.total * s.downPct / 100 / 5) * 5; car.quote.tax = Math.round(car.total - car.total / (1 + s.taxPct / 100)); } }
      db.stays.push(b); if (!u.phone) u.phone = who.phone; log(`Séjour ${b.ref} créé`); return { id: b.id, car: car ? car.id : '' };
    },
    /* Paiement groupé séjour et voiture : une somme, répartie sur les deux dossiers. */
    stayPay({ db, me, p, now, staff, log, need, find, bk, ctx }) {
      const b = bk(), o = b.pack && find(b.pack); need(o && o.userId === b.userId, 'Aucune offre groupée sur ce dossier.'); need(![b, o].some(x => ['cancelled', 'expired'].includes(x.status)), 'Cette réservation est close.'); const A = Math.max(0, balance(b)), Z = Math.max(0, balance(o)), da = Math.max(0, b.quote.down - paid(b)), dz = Math.max(0, o.quote.down - paid(o)), amount = int(p.amount, 5), method = PAY[p.method] ? p.method : fail('Moyen de paiement inconnu.');
      need(amount <= A + Z, 'Le montant dépasse le reste à payer.'); need(staff || str(p.ref) || method === 'cash', 'Indiquez la référence de la transaction.'); need(da + dz === 0 || amount >= da + dz, `L’acompte des deux réservations est de ${fr(da + dz)} F.`);
      const rest = amount - da - dz, wide = A + Z - da - dz; let a = da + (wide > 0 ? Math.round(rest * (A - da) / wide / 5) * 5 : 0); a = Math.min(A, Math.max(amount - Z, a)); const mk = x => ({ id: ctx.id(), at: now, amount: x, whole: amount, method, ref: str(p.ref, 60), kind: 'loc', status: staff ? 'ok' : p.online ? 'online' : 'declared', by: me.name }), x = mk(a), y = mk(amount - a);
      if (a > 0 && amount - a > 0) { x.twin = { b: o.id, p: y.id }; y.twin = { b: b.id, p: x.id }; } if (a > 0) b.payments.push(x); if (amount - a > 0) o.payments.push(y); for (const z of [b, o]) autoConfirm(db, z); log(`Paiement groupé de ${amount} sur ${b.ref} et ${o.ref}`); return a > 0 ? { id: x.id, on: b.id } : { id: y.id, on: o.id };
    },
    guests({ p, now, staff, need, bk, log }) {
      const b = bk(); need(b.reg, 'Séjour introuvable.'); need(['pending', 'confirmed'].includes(b.status) || staff && b.status === 'ongoing', 'Le registre est clos.'); const L = (Array.isArray(p.list) ? p.list : []).slice(0, 40).map(g => ({ last: str(g.last, 60), first: str(g.first, 60), birth: str(g.birth, 10), nat: str(g.nat, 40), doc: ['CNI', 'Passeport', 'Carte consulaire', 'Titre de séjour', 'Permis', 'Extrait de naissance'].includes(g.doc) ? g.doc : '', num: str(g.num, 40), origin: str(g.origin, 60) })).filter(g => g.last || g.first);
      need(L.length <= b.quote.guests, `Le séjour est prévu pour ${b.quote.guests} personne${b.quote.guests > 1 ? 's' : ''}.`); for (const g of L) { need(g.last && g.first && isD(g.birth) && g.nat && g.doc && g.num, `Complétez la fiche de ${g.first || g.last} : nom, prénom, naissance, nationalité et pièce d’identité.`); need(g.birth <= day(now), 'Date de naissance invalide.'); } b.reg = L; log(`Registre de ${b.ref} : ${L.length} personne${L.length > 1 ? 's' : ''}`);
    },
    stayIn({ db, me, p, now, staff, need, bk, imgs, log }) {
      need(staff); const b = bk(), h = by(db.homes, b.homeId); need(b.status === 'confirmed', 'Le séjour doit être confirmé.'); need(day(now) >= day(b.from), `L’arrivée est prévue le ${dfr(b.from)}.`); need(!db.stays.some(x => x.homeId === h.id && x.status === 'ongoing'), 'Le client précédent n’est pas encore sorti.'); need(!db.cleans.some(c => c.homeId === h.id && c.status === 'todo'), 'Terminez d’abord le ménage.');
      need(b.reg.length === b.quote.guests, `Le registre doit compter ${b.quote.guests} personne${b.quote.guests > 1 ? 's' : ''}.`); need(b.sign, 'Le client doit d’abord signer le contrat.'); need(!b.dep.amount || p.dep, 'Confirmez la réception de la caution.');
      b.in = { at: now, meter: num(p.meter || 0), missing: (p.missing || []).filter(n => h.items.some(i => i.name === n)), photos: imgs(p.photos), by: me.name, items: h.items.map(i => ({ ...i })) }; b.status = 'ongoing'; if (b.dep.amount) b.dep.status = 'held'; log(`Arrivée ${b.ref}`);
    },
    stayOut({ db, me, p, now, s, staff, need, bk, imgs, log, ctx }) {
      need(staff); const b = bk(); need(b.status === 'ongoing', 'Ce séjour n’est pas en cours.'); const meter = num(p.meter || 0); need(!b.in.meter || !meter || meter >= b.in.meter, 'L’index du compteur ne peut pas baisser.'); const lost = stayCosts(db, b, p, now);
      b.extras.push(...lost); b.out = { at: now, meter, lost: (p.lost || []).map(l => ({ name: str(l.name, 60), n: int(l.n, 0, 500) })), photos: imgs(p.photos), by: me.name }; b.status = 'done'; db.cleans.push({ id: ctx.id(), homeId: b.homeId, stayId: b.id, at: now, status: 'todo', who: '', photos: [] }); log(`Départ ${b.ref}`);
    },
    stayExt({ db, p, now, staff, need, bk, log }) {
      need(staff); const b = bk(), h = by(db.homes, b.homeId); need(['confirmed', 'ongoing'].includes(b.status), 'Ce séjour ne peut pas être prolongé.'); need(isD(p.to) && p.to > day(b.to), 'Le nouveau départ doit suivre le départ prévu.'); need(homeFree(db, h.id, day(b.from), p.to, b.id), 'La résidence est réservée juste après.');
      const c = stayMore(db, b, p.to, now); b.extras.push({ k: 'ext', label: `Prolongation de ${c.n} nuit${c.n > 1 ? 's' : ''}`, amount: c.rent }, { k: 'tax', label: `Taxe communale de nuitée, ${c.n} nuit${c.n > 1 ? 's' : ''}`, amount: c.tax }); b.to = `${p.to}T${h.outHour}`; b.quote.nights += c.n; if (b.fne) b.fneStale = true; log(`Séjour ${b.ref} prolongé jusqu’au ${dfr(p.to)}`);
    },
    clean({ db, me, p, now, staff, need, imgs, log }) { need(staff); const c = by(db.cleans, p.id); need(c && c.status === 'todo', 'Ménage déjà terminé.'); c.status = 'done'; c.who = str(p.who, 60) || me.name; c.note = str(p.note, 300); c.photos = imgs(p.photos); c.doneAt = now; log(`Ménage fait : ${by(db.homes, c.homeId).name}`); },
    taxPaid({ db, me, p, now, admin, need, log }) { need(admin, 'Réservé à l’administrateur.'); const x = taxMonths(db).find(y => y.m === p.m && y.commune === p.commune); need(x && x.due, 'Rien à reverser pour ce mois.'); db.taxes = db.taxes.filter(y => y.m !== p.m || y.commune !== p.commune); db.taxes.push({ m: p.m, commune: p.commune, amount: x.due, ref: str(p.ref, 60), at: now, by: me.name }); log(`Taxe de nuitée ${p.m}, ${p.commune}, reversée : ${x.due}`); }
  };
  function stayCosts(db, b, p, now) {
    const out = []; for (const l of p.lost || []) { const i = b.in.items.find(x => x.name === l.name && !b.in.missing.includes(x.name)), n = int(l.n, 0, 500); if (!i || !n) continue; if (n > i.n) fail(`${i.name} : ${i.n} au plus.`); if (i.cost) out.push({ k: 'dmg', label: `${n > 1 ? n + ' × ' : ''}${i.name}, manquant ou abîmé`, amount: n * i.cost }); }
    if (+p.damage > 0) out.push({ k: 'dmg', label: 'Dégâts : ' + (str(p.damageText, 60) || 'constatés au départ'), amount: int(p.damage) }); const late = (t(now) - t(b.to)) / H - 1; if (late > 0 && db.settings.homeLateFee) { const h = Math.ceil(late); out.push({ k: 'late', label: `Départ en retard de ${h} h`, amount: Math.min(h * db.settings.homeLateFee, Math.ceil(h / 24) * by(db.homes, b.homeId).night) }); } return out;
  }
  function stayMore(db, b, to, now) { const h = by(db.homes, b.homeId), n = Math.round((t(to) - t(day(b.to))) / D), q = homeQuote({ ...db, homes: [{ ...h, active: true, minNights: 1 }] }, { homeId: h.id, from: day(b.to), to, guests: b.quote.guests }, now); return { n, rent: q.lines.filter(l => ['base', 'tier'].includes(l.k)).reduce((a, l) => a + l.amount, 0), tax: q.tax }; }

  function homeSeed() {
    const inv = (...a) => a.map(([n, name, cost]) => ({ n, name, cost })), std = [[1, 'Téléviseur', 180000], [1, 'Télécommande climatiseur', 10000], [2, 'Clés', 15000], [6, 'Verres', 1500], [6, 'Assiettes', 2000], [2, 'Draps', 15000], [4, 'Serviettes', 6000], [1, 'Fer à repasser', 15000]];
    const H_ = (id, name, type, area, zone, guests, beds, baths, night, week, month, hue, features, x) => ({ id, name, type, area, zone, address: area, access: 'Le gardien remet les clés sur présentation de la référence.', guests, beds, baths, night, week, month, cleanFee: type === 'villa' ? 25000 : 10000, deposit: night * 2, minNights: 1, inHour: '14:00', outHour: '11:00', features, items: inv(...std), photos: [], hue, ownerId: '', ownerPct: 0, active: true, commune: { zone4: 'Marcory', riviera: 'Cocody', plateaux: 'Cocody', assinie: 'Adiaké', yakro: 'Yamoussoukro' }[id], ...x });
    return [H_('zone4', 'Studio Zone 4', 'studio', 'Marcory Zone 4', 'abidjan', 2, 1, 1, 30000, 180000, 600000, '#d9573f', ['Climatisation', 'Wifi', 'Cuisine équipée', 'Gardien']), H_('riviera', 'Appartement Riviera', 'p2', 'Cocody Riviera 3', 'abidjan', 4, 2, 1, 45000, 280000, 950000, '#c98a2b', ['Climatisation', 'Wifi', 'Balcon', 'Parking', 'Groupe électrogène']), H_('plateaux', 'Résidence Deux Plateaux', 'p3', 'Cocody Deux Plateaux', 'abidjan', 6, 3, 2, 70000, 430000, 1500000, '#8c4a79', ['Climatisation', 'Wifi', 'Lave-linge', 'Parking', 'Gardien']), H_('assinie', 'Villa Assinie', 'villa', 'Assinie-Mafia', 'petite', 10, 5, 4, 200000, 1200000, 0, '#2f7f86', ['Piscine', 'Accès plage', 'Climatisation', 'Cuisinier sur demande', 'Parking'], { minNights: 2 }), H_('yakro', 'Appartement Yamoussoukro', 'p2', 'Yamoussoukro', 'yakro', 4, 2, 1, 35000, 210000, 700000, '#4f6d3a', ['Climatisation', 'Wifi', 'Parking'])];
  }
  function homeFill(db, now) {
    let n = 0; const id = () => 'h' + (++n), adm = by(db.users, 'admin'), at = (d, h) => iso(t(day(now)) + d * D + h * H), D_ = d => at(d, 0).slice(0, 10), sig = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    for (const [i, p] of [['riviera', 75], ['plateaux', 75]]) Object.assign(by(db.homes, i), { ownerId: 'didier', ownerPct: p });
    const go = (hid, uid, d0, d1, upto, x = {}) => { const u = by(db.users, uid), A = (a, p, w) => act(db, adm, a, p, { now: w, id }), made = at(Math.min(d0 - 6, -1), 10), r = A('stay', { userId: uid, who: { name: u.name, phone: u.phone, birth: u.birth, flight: x.air ? 'EX 123' : '' }, q: { homeId: hid, from: D_(d0), to: D_(d1), guests: x.g || 1, airport: x.air } }, made), b = by(db.stays, r.id), pay = a => A('pay', { id: b.id, amount: a, method: x.pay || 'wave', ref: 'EXEMPLE' }, made); if (upto === 'pending') { b.status = 'pending'; b.payments.push({ id: id(), at: made, amount: b.quote.down, method: 'orange', ref: 'EXEMPLE-R', kind: 'loc', status: 'declared', by: u.name }); return b; } pay(upto === 'confirmed' ? b.quote.down : b.total); b.sign = sig; b.signAt = made; const [f, l] = u.name.split(' '); if (!x.noReg) A('guests', { id: b.id, list: Array.from({ length: x.g || 1 }, (_, k) => ({ first: k ? 'Invité ' + k : f, last: l, birth: '1990-05-14', nat: 'Ivoirienne', doc: 'CNI', num: 'EXEMPLE-' + (k + 1), origin: 'Paris' })) }, made); if (upto === 'confirmed') return b; A('stayIn', { id: b.id, dep: true, meter: x.m || 1000 }, at(d0, 15)); if (upto === 'ongoing') return b; A('stayOut', { id: b.id, meter: (x.m || 1000) + (d1 - d0) * 9, lost: x.lost || [] }, at(d1, 10)); const o = Math.max(0, balance(b)); if (o) A('pay', { id: b.id, amount: o, method: 'cash' }, at(d1, 10)); if (!x.keep) A('dep', { id: b.id }, at(d1, 10)); if (!x.dirty) A('clean', { id: db.cleans.at(-1).id, who: 'Mariam Exemple' }, at(d1, 13)); return b; };
    go('riviera', 'marc', -58, -50, 'done', { m: 4120, g: 2 }); go('plateaux', 'nadia', -44, -30, 'done', { m: 9010, g: 3 }); go('zone4', 'jean', -26, -21, 'done', { m: 2200 }); go('riviera', 'fatou', -19, -12, 'done', { m: 4230, g: 2, lost: [{ name: 'Verres', n: 2 }] }); go('assinie', 'paul', -9, -6, 'done', { m: 15200, g: 4 }); go('zone4', 'nadia', -5, 0, 'done', { m: 2260, dirty: 1, keep: 1 });
    go('riviera', 'awa', -2, 5, 'ongoing', { m: 4300, g: 2, air: 1 }); go('plateaux', 'jean', 0, 4, 'confirmed', { g: 3 }); go('zone4', 'marc', 1, 4, 'confirmed', { noReg: 1 }); go('assinie', 'fatou', 5, 8, 'pending', { g: 6 }); go('yakro', 'paul', 2, 6, 'confirmed');
    db.expenses.push({ id: id(), label: 'Facture d’électricité', date: D_(-14), amount: 38000, vehicleId: '', homeId: 'riviera', photo: '' }, { id: id(), label: 'Réparation climatiseur', date: D_(-28), amount: 45000, vehicleId: '', homeId: 'plateaux', photo: '' }); db.homeOff.push({ id: id(), homeId: 'yakro', from: D_(8), to: D_(11), reason: 'Peinture' });
    for (const x of taxMonths(db)) if (x.limit < D_(-20)) db.taxes.push({ m: x.m, commune: x.commune, amount: x.due, ref: 'EXEMPLE', at: at(-20, 9), by: 'Gérant démo' });
    remind(db, now, id);
  }

  return { waits, IDKIND, sameLic, licKey, idKeep, idEnd, purgeIds, homeQuote, homeBusy, homeFree, taxOf, taxMonths, stayCosts, stayMore, settle, HTYPES, ZTAX, isStaff, trust, ownerReport, bookingShare, gpsPoint, seen, dist, understand, talk, remind, migrate, invoice, Reseau, linked, t, iso, day, isDT, isD, nowIn, daysOf, quote, busy, clash, isFree, due, paid, balance, refundRate, returnCosts, extendCost, occupancy, advise, view, act, confirmPayment, seed, sweep, H, D, STATUS, CATS, BODIES, DOCS, PAY, PROT, ZONES, MODULES, LIVE };
});
