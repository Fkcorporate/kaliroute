'use strict';
(async () => {
  if (MKT) { try { await M.load(); fromHash(); render(); } catch (e) { document.querySelector('#app').innerHTML = '<p class="wait">Le service ne répond pas. Rechargez la page dans un instant.</p>'; } return; }
  if (CONS) { try { await K.load(); fromHash(); render(); } catch (e) { document.querySelector('#app').innerHTML = '<p class="wait">Le service ne répond pas. Rechargez la page dans un instant.</p>'; } setInterval(async () => { if (document.hidden || $('#dlg').open || !K.st || !K.st.me || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName) || ['page', 'formules', 'verif'].includes(K.v)) return; try { await K.load(); render(); } catch (e) { } }, 60000); return; }
  try { await load(); } catch (e) { document.querySelector('#app').innerHTML = '<p class="wait">Le service ne répond pas. Rechargez la page dans un instant.</p>'; return; }
  const hot = self.claude && self.claude.hot, start = d => { if (d && d.s) { for (const k of ['s', 'q', 'who', 'f', 'adv', 'cli', 'terms', 'h', 'hq']) if (k in d) S[k] = d[k]; } initSearch(); fromHash(); render(); };
  if (hot && hot.snapshot) hot.snapshot(() => ({ s: S.s, q: S.q, who: S.who, f: S.f, adv: S.adv, cli: S.cli, terms: S.terms, h: S.h, hq: S.hq }));
  if (hot && hot.ready) hot.ready(start); else start();
  if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { });
  if (!DEMO) { setInterval(flush, 20000); flush(); }
  if (!DEMO) setInterval(async () => { const a = document.activeElement; if (document.hidden || $('#dlg').open || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) return; try { await load(); if (S.view.startsWith('g-') || S.view === 'locations') render(); } catch (e) { } }, 45000);
})();
