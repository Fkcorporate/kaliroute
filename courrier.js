/* E-mails de la plateforme, envoyés par Brevo. Sans clé, rien ne part et l'application marche comme avant. */
'use strict';
module.exports = ({ E, P, save, BASE, Core }) => {
  const URL_ = E.BREVO_URL || 'https://api.brevo.com/v3/smtp/email', FROM = (E.MAIL_FROM || '').trim(), on = !!(E.BREVO_API_KEY && FROM), Q = [];
  const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), F = n => new Intl.NumberFormat('fr-FR').format(n).replace(/\s/g, ' ') + ' F', D = s => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}${s.length > 10 ? ' à ' + s.slice(11, 16).replace(':', ' h ') : ''}`, brand = () => P.site.brand || 'Kaliroute';
  const page = m => `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#f6f4f6;font-family:Arial,Helvetica,sans-serif;color:#17101c"><div style="max-width:560px;margin:0 auto;padding:28px 18px"><p style="font-size:19px;font-weight:bold;margin:0 0 18px">${h(brand())}</p><div style="background:#ffffff;border-radius:18px;padding:28px 24px"><h1 style="font-size:23px;line-height:1.25;margin:0 0 14px">${h(m.subject)}</h1>${m.lines.filter(Boolean).map(l => `<p style="font-size:16px;line-height:1.55;margin:0 0 12px">${h(l)}</p>`).join('')}${m.link ? `<p style="margin:22px 0 4px"><a href="${h(m.link)}" style="display:inline-block;background:#17101c;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 24px;border-radius:99px">${h(m.button || 'Ouvrir')}</a></p>` : ''}</div><p style="font-size:13px;color:#6a626e;margin:16px 4px">${h(m.foot || `Message automatique de ${brand()}.`)}</p></div></body></html>`;
  async function post(m) {
    let r; try { r = await fetch(URL_, { method: 'POST', redirect: 'error', headers: { 'api-key': E.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ sender: { name: brand(), email: FROM }, to: [{ email: m.to, ...(m.name ? { name: m.name } : {}) }], ...(m.reply ? { replyTo: { email: m.reply } } : {}), subject: m.subject, htmlContent: page(m) }), signal: AbortSignal.timeout(15000) }); } catch (e) { return { ok: false, again: true, err: 'service d’envoi injoignable' }; }
    if (r.ok) return { ok: true }; const j = await r.json().catch(() => ({})); return { ok: false, again: r.status === 429 || r.status >= 500, err: String(j.message || r.status).slice(0, 160) };
  }
  let busy = false;
  async function flush() {
    if (busy || !on) return; busy = true;
    try { for (const m of Q.splice(0, 60)) { const r = await post(m); m.tries = (m.tries || 0) + 1; if (!r.ok && r.again && m.tries < 5) { m.next = 1; Q.push(m); if (Q[0] === m) break; continue; } P.maillog.push({ at: Core.nowIn(), to: m.to, subject: m.subject, ok: r.ok, err: r.ok ? '' : r.err }); if (P.maillog.length > 200) P.maillog.splice(0, 60); save(); } } finally { busy = false; }
  }
  const send = m => { if (!on || !m.to) return false; Q.push(m); if (Q.length > 2000) Q.shift(); setImmediate(flush); return true; };
  const admin = m => send({ ...m, to: E.SUPER_EMAIL, link: BASE + '/console' + (m.at ? '#' + m.at : ''), button: 'Ouvrir la console' });

  /* Suit les dossiers d'un loueur : à chaque enregistrement, ce qui a changé déclenche le bon message. */
  const all = T => [...T.db.bookings, ...T.db.stays], snap = T => Object.fromEntries(all(T).map(b => [b.id, [b.status, b.payments.filter(p => p.status === 'declared').length, b.messages.length]])), last = new Map();
  const pros = T => [...new Set(T.db.users.filter(u => u.role === 'admin' && u.email).map(u => u.email))].slice(0, 5);
  function watch(T) {
    const old = T.snap, now = snap(T); T.snap = now; if (!on || !old) return; const by = T.by || '', slug = T.slug;
    for (const b of all(T)) {
      const a = old[b.id], z = now[b.id]; if (a && a[0] === z[0] && a[1] === z[1] && a[2] === z[2]) continue;
      const x = b.homeId ? T.db.homes.find(v => v.id === b.homeId) : T.db.vehicles.find(v => v.id === b.vehicleId), what = x ? b.homeId ? x.name : `${x.brand} ${x.model}` : 'Réservation', dates = `Du ${D(b.from)} au ${D(b.to)}.`, u = T.db.users.find(v => v.id === b.userId) || {}, co = T.row.name;
      const C = (subject, lines, button) => send({ to: b.who.email || u.email, name: b.who.name, subject, lines, link: `${BASE}/l/${slug}/#resa-${b.ref}`, button: button || 'Voir ma réservation', reply: T.row.email, foot: `Envoyé par ${brand()} pour ${co}.` }), L = (subject, lines, button) => { if (!T.row.noMail) for (const to of pros(T)) send({ to, subject, lines, link: `${BASE}/l/${slug}/#resa-${b.ref}`, button: button || 'Ouvrir le dossier', foot: `Vous recevez ce message car votre espace ${brand()} est ouvert. Réglage dans Mes annonces.` }); };
      if (!a) {
        const car = !b.homeId && b.pack; if (car) continue; const both = b.pack ? ' avec voiture' : '';
        if (by !== 'staff') L(`Nouvelle réservation : ${what}${both}`, [`${b.who.name}, ${b.who.phone}.`, dates, `Total ${F(b.total)}, référence ${b.ref}.`, b.status === 'pending' ? 'Elle attend l’acompte du client ou votre confirmation.' : ''], 'Voir la demande');
        C(b.status === 'pending' ? `Votre demande est enregistrée : ${what}` : `Votre réservation : ${what}`, [`${co} a bien reçu votre réservation ${b.ref}.`, dates, `Total ${F(b.total)}.`, b.status === 'pending' && b.quote.down ? `Réglez l’acompte de ${F(b.quote.down)} directement au loueur pour la confirmer.` : ''], b.status === 'pending' ? 'Régler l’acompte' : '');
      } else {
        if (a[0] !== z[0]) {
          if (z[0] === 'confirmed') { C(`Réservation confirmée : ${what}`, [`${co} a confirmé votre réservation ${b.ref}.`, dates, `Téléphone du loueur : ${T.db.settings.phone || T.row.phone}.`]); if (by !== 'staff') L(`Réservation confirmée : ${what}`, [`${b.who.name}, ${b.who.phone}.`, dates]); }
          if (z[0] === 'cancelled') { if (by !== 'client') C(`Réservation annulée : ${what}`, [`La réservation ${b.ref} chez ${co} est annulée.`, dates]); if (by !== 'staff') L(`Réservation annulée : ${what}`, [`${b.who.name} n’a plus la réservation ${b.ref}.`, dates]); }
          if (z[0] === 'expired') C(`Demande expirée : ${what}`, [`L’acompte n’a pas été reçu à temps, la réservation ${b.ref} n’est plus gardée.`, 'Vous pouvez refaire une demande si l’offre est toujours libre.']);
        }
        if (z[1] > a[1] && by !== 'staff') { const p = b.payments.filter(y => y.status === 'declared').at(-1); L(`Paiement à vérifier : ${F(p.amount)}`, [`${b.who.name} déclare un paiement pour ${what}, ${b.ref}.`, p.ref ? `Référence : ${p.ref}.` : '', 'Vérifiez que l’argent est bien arrivé avant d’accepter.'], 'Vérifier'); }
        if (z[2] > a[2]) { const m = b.messages.at(-1), k = b.id + m.role; if (Date.now() - (last.get(k) || 0) > 6e5) { last.set(k, Date.now()); if (last.size > 5000) last.clear(); (m.role === 'client' ? L : C)(`Nouveau message : ${what}`, [`${m.role === 'client' ? b.who.name : co} vous a écrit au sujet de ${b.ref}.`], 'Lire et répondre'); } }
      }
    }
  }
  /* Questions avant réservation : un message au loueur, puis un au client quand il reçoit sa réponse. */
  const snapQ = T => Object.fromEntries((T.db.asks || []).map(a => [a.id, a.msgs.length]));
  function watchQ(T) {
    const old = T.snapQ, now = snapQ(T); T.snapQ = now; if (!on || !old) return;
    for (const a of T.db.asks) { if (!(now[a.id] > (old[a.id] || 0))) continue; const m = a.msgs.at(-1), k = a.id + m.role, u = T.db.users.find(v => v.id === a.userId) || {}, co = T.row.name; if (Date.now() - (last.get(k) || 0) < 6e5) continue; last.set(k, Date.now());
      if (m.role === 'client') { if (!T.row.noMail) for (const to of pros(T)) send({ to, subject: `Question sur ${a.title}`, lines: [`${a.name} vous demande :`, m.text.slice(0, 400)], link: `${BASE}/l/${T.slug}/#g-messages`, button: 'Répondre', foot: `Vous recevez ce message car votre espace ${brand()} est ouvert. Réglage dans Mes annonces.` }); }
      else send({ to: u.email, name: u.name, subject: `${co} vous a répondu`, lines: [`Au sujet de ${a.title} :`, m.text.slice(0, 400)], link: `${BASE}/l/${T.slug}/#questions`, button: 'Lire et répondre', foot: `Envoyé par ${brand()} pour ${co}.` }); }
  }
  return { watchQ, snapQ, on, send, admin, flush, watch, snap, post, pending: () => Q.length };
};
