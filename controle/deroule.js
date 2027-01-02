/* Le déroulé d'un contrôle : pièce, dos de la carte, puis visage en direct avec des mouvements tirés au hasard.
   C'est le serveur qui décide de chaque étape. Le téléphone ne fait qu'envoyer des images. */
'use strict';
const crypto = require('crypto');
const SEUIL = { oui: .40, doute: .28, suite: .25, vivant: .6, tourne: .16, face: .09, pres: 1.28 }, KINDS = { cni: 'Carte d’identité', passeport: 'Passeport', permis: 'Permis de conduire' };
const SAY = { face: 'Regardez droit devant vous', gauche: 'Tournez lentement la tête vers votre gauche', droite: 'Tournez lentement la tête vers votre droite', approche: 'Approchez votre visage', fin: 'Revenez bien en face' };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }, median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const begin = (kind, now = Date.now(), oui) => ({ oui: oui >= .3 && oui <= .7 ? oui : SEUIL.oui, img: {}, seen1: new Map(), still: 0, kind: KINDS[kind] ? kind : 'cni', step: 'piece', order: ['face', ...shuffle(['gauche', 'droite', 'approche']), 'fin'], at: 0, hold: 0, t0: now, live: [], front: [], doc: null, mrz: null, tries: 0, odd: 0 });
const view = s => ({ step: s.step, say: s.step === 'visage' ? SAY[s.order[s.at]] : '', ask: s.step === 'visage' ? s.order[s.at] : '', n: s.at, of: s.order.length });

async function piece(C, s, buf) {                                              // côté photo
  let im = C.open(buf), L = await C.faces(im, 960); if (!L.length) for (const k of [1, 3, 2]) { const r = C.rotate(im, k), l = await C.faces(r, 960); if (l.length) { im = r; L = l; break; } }
  const f = L[0], no = m => ({ ok: false, msg: m, ...view(s) }); if (!f) return no('Le visage de la pièce n’est pas visible. Posez-la bien à plat, sans reflet, et remplissez le cadre.');
  if (f.w > im.w * .36) return no('Photographiez la pièce entière, pas un visage.');      // sur une vraie pièce, le portrait occupe moins du tiers de la largeur
  const q = C.look(im, f), eye = Math.hypot(f.p[1][0] - f.p[0][0], f.p[1][1] - f.p[0][1]); if (eye < 26) return no('La photo de la pièce est trop petite. Approchez la pièce.'); if (q.lum > 232 || q.sd < 14) return no('Il y a un reflet ou trop de lumière sur la photo.'); if (q.lum < 35) return no('L’image est trop sombre.'); if (eye > 45 && q.net < 9) return no('L’image est floue. Posez la pièce et gardez le téléphone immobile.');
  s.doc = await C.print2(im, f); s.copy = C.colour(im) < .8; s.img.piece = buf; if (s.kind === 'passeport') { s.mrz = await C.mrz(im); if (!s.mrz && ++s.tries < 3) return no('Les deux lignes codées du bas ne sont pas lisibles. Cadrez toute la page, sans reflet.'); } s.step = s.kind === 'cni' ? 'verso' : 'visage'; s.tries = 0; s.t0 = Date.now(); return { ok: true, ...view(s) };
}
async function verso(C, s, buf) { s.img.verso = buf; s.mrz = await C.mrz(C.open(buf)); if (!s.mrz && ++s.tries < 3) return { ok: false, msg: 'Les trois lignes codées du dos ne sont pas lisibles. Cadrez toute la carte, sans reflet.', ...view(s) }; s.step = 'visage'; s.t0 = Date.now(); return { ok: true, ...view(s) }; }

async function visage(C, s, buf, now = Date.now()) {
  const tip = (msg, x) => { s.hold = 0; return { ok: false, msg, ...view(s), ...x }; }; if (now - s.t0 > 120000) return finish(C, s, 'temps'); const im = C.open(buf), L = await C.faces(im, 320), f = L[0], want = s.order[s.at];
  const g = C.sign(im), k = (s.seen1.get(g) || 0) + 1; s.seen1.set(g, k); if (k > s.still) s.still = k;
  if (!f) return tip('Placez votre visage dans l’ovale.'); if (L[1] && L[1].w > f.w * .45) return tip('Une seule personne à la fois.'); const r = f.w / im.w, cx = (f.x + f.w / 2) / im.w, q = C.look(im, f), p = C.pose(f), near = want === 'approche';
  if (q.lum < 45) return tip('Il fait trop sombre. Tournez-vous vers la lumière.'); if (q.lum > 225) return tip('Trop de lumière sur votre visage.'); if (!near && r < .26) return tip('Rapprochez-vous un peu.'); if (!near && r > .68) return tip('Éloignez-vous un peu.'); if (Math.abs(cx - .5) > .24) return tip('Centrez votre visage.'); if (Math.abs(p.roll) > 22) return tip('Gardez la tête droite.');
  const good = want === 'gauche' ? p.yaw > SEUIL.tourne : want === 'droite' ? p.yaw < -SEUIL.tourne : near ? s.wide && r > s.wide * SEUIL.pres && Math.abs(p.yaw) < .14 : Math.abs(p.yaw) < SEUIL.face; if (!good) return tip('');
  if (++s.hold < 2) return { ok: false, msg: 'Ne bougez plus…', ...view(s) };
  const e = await C.print(im, f); if (s.base && C.cos(s.base, e) < SEUIL.suite) { s.hold = 0; if (++s.odd > 6) return finish(C, s, 'autre'); return { ok: false, msg: 'Gardez votre visage bien visible.', ...view(s) }; }      // la même personne du début à la fin
  if (!s.base) s.base = e; if (want === 'face' || want === 'fin') { s.front.push(await C.print2(im, f)); s.live.push(await C.alive(im, f)); if (!s.best || q.net * (1 - Math.abs(p.yaw)) > s.best) { s.best = q.net * (1 - Math.abs(p.yaw)); s.img.selfie = buf; } if (want === 'face') s.wide = r; if (s.hold < (want === 'face' ? 4 : 3)) return { ok: false, msg: 'Ne bougez plus…', ...view(s) }; }
  if (near) s.live.push(await C.alive(im, f));      // de près, le grain du papier ou de l'écran se voit mieux
  s.hold = 0; s.at++; return s.at >= s.order.length ? finish(C, s) : { ok: true, ...view(s) };
}
function finish(C, s, why) {
  const r = { fini: true, flags: [] }, age = s.mrz && (Date.now() - Date.parse(s.mrz.birth)) / 31557600000, today = new Date().toISOString().slice(0, 10), F = r.flags; s.step = 'fini'; if (why) { r.st = 'end'; F.push(why); return { ok: true, step: 'fini', result: r }; }
  const m = C.cos(s.doc, C.mean(s.front)), v = median(s.live); F.push(m >= s.oui ? 'visage' : m >= SEUIL.doute ? 'visage-doute' : 'visage-non'); F.push(v >= SEUIL.vivant ? 'vivant' : 'vivant-non'); F.push(s.kind === 'permis' ? 'sans-code' : !s.mrz ? 'code-non-lu' : s.mrz.exp < today ? 'expiree' : s.mrz.whole ? 'piece' : 'code-doute'); if (age && age < 18) F.push('mineur'); if (s.copy) F.push('copie'); if (s.still >= 4) F.push('figee');
  /* Réussi seulement si tout concorde. Le moindre doute revient au loueur, qui garde toujours la décision. */
  r.st = F.includes('visage-non') ? 'no' : ['visage', 'vivant', 'piece'].every(x => F.includes(x)) && !['mineur', 'copie', 'figee'].some(x => F.includes(x)) ? 'ok' : 'review'; r.name = s.mrz ? `${s.mrz.first} ${s.mrz.last}`.trim() : ''; r.birth = s.mrz ? s.mrz.birth : ''; r.exp = s.mrz ? s.mrz.exp : ''; r.num = s.mrz ? s.mrz.nat + s.mrz.number : ''; r.img = s.img; r.doc = KINDS[s.kind]; r.note = { visage: Math.round(m * 100) / 100, vivant: Math.round(v * 100) / 100 }; return { ok: true, step: 'fini', result: r };
}
module.exports = { begin, view, piece, verso, visage, finish, KINDS, SEUIL };
