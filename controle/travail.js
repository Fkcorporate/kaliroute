/* Processus séparé : garde les contrôles en cours en mémoire, jamais sur le disque, et s'arrête quand il ne sert plus. */
'use strict';
const C = require('./calcul.js'), R = require('./deroule.js'), S = new Map(); let chain = Promise.resolve();
const todo = async m => {
  const now = Date.now(); for (const [k, s] of S) if (now - s.seen > 6e5) S.delete(k); if (m.do === 'start') { if (S.size >= 6 && !S.has(m.uid)) return { err: 'Plusieurs contrôles sont en cours. Réessayez dans deux minutes.' }; const s = R.begin(m.kind, now, m.oui); s.seen = now; S.set(m.uid, s); return R.view(s); }
  const s = S.get(m.uid); if (!s) return { err: 'Ce contrôle a expiré. Recommencez.' }; s.seen = now; if (s.step !== m.step) return { ok: false, ...R.view(s) }; if (++s.calls > 400) { S.delete(m.uid); return { err: 'Trop d’images reçues. Recommencez.' }; } s.calls = s.calls || 1;
  let r; try { r = await R[m.step](C, s, Buffer.from(m.img)); } catch (e) { if (e.message !== 'image' && !/JPEG|marker|memory|resolution/i.test(e.message)) console.error('contrôle', e.message); return { ok: false, msg: 'Image illisible. Réessayez.', ...R.view(s) }; } if (r.step === 'fini') S.delete(m.uid); return r;
};
process.on('message', m => { chain = chain.then(() => todo(m)).catch(e => ({ err: 'Le contrôle a échoué. Réessayez.' })).then(r => process.send({ id: m.id, r })); }); process.on('disconnect', () => process.exit(0));
