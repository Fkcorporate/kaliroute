/* Fluidité : l'écran n'est jamais reconstruit pour rien, et chaque changement d'écran est animé. */
'use strict';
/* Met à jour une page existante en ne touchant que ce qui change : le focus, le défilement et les animations sont conservés. */
function morph(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
  if (a.nodeType === 3 || a.nodeType === 8) { if (a.data !== b.data) a.data = b.data; return; }
  if (a.nodeType !== 1) return;
  const oldV = a.getAttribute('value');
  if (a.nodeName === 'DETAILS' && a.open) b.open = true;
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name); for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.nodeName === 'INPUT') { if (a.type === 'checkbox' || a.type === 'radio') a.checked = b.checked; else if (a.type !== 'file' && (['i', 'l', 'r', 'h'].some(k => k in a.dataset) ? a.value !== b.value : oldV !== b.getAttribute('value'))) a.value = b.value; return; }
  if (a.nodeName === 'TEXTAREA') { if (a.defaultValue !== b.defaultValue) { a.defaultValue = b.defaultValue; a.value = b.value; } return; }
  const x = [...a.childNodes], y = [...b.childNodes]; for (let i = 0; i < y.length; i++) x[i] ? morph(x[i], y[i]) : a.append(y[i]); for (let i = y.length; i < x.length; i++) x[i].remove();
  if (a.nodeName === 'SELECT' && a.value !== b.value) a.value = b.value;
}
function paint(el, html, fresh, after) { const n = el.cloneNode(false); n.innerHTML = html; if (after) after(n); if (fresh) el.replaceChildren(...n.childNodes); else morph(el, n); }

const calm = matchMedia('(prefers-reduced-motion:reduce)');
/* Change d'écran avec une transition : av (on avance), ar (on revient), rien (fondu). */
function turn(fn, dir) {
  if (!document.startViewTransition || calm.matches || document.hidden || $('#dlg').open) return fn();
  const h = document.documentElement; if (dir) h.dataset.dir = dir; else delete h.dataset.dir; const t = document.startViewTransition(fn); t.ready.catch(() => { }); TR = t; t.finished.catch(() => { }).finally(() => { if (TR === t) TR = null; document.querySelectorAll('[data-vt]').forEach(e => { e.style.viewTransitionName = ''; delete e.dataset.vt; }); });
}
/* Une touche pendant l'animation la termine aussitôt et n'est jamais perdue : le navigateur, seul, l'ignorerait. */
let TR = null, late = null;
document.addEventListener('pointerdown', () => { late = TR; if (TR) TR.skipTransition(); }, true);
document.addEventListener('click', e => { const t = late; late = null; if (!t || e.target !== document.documentElement) return; t.finished.catch(() => { }).finally(() => { const el = document.elementFromPoint(e.clientX, e.clientY), k = el && el.closest('button,a,label,input,select,textarea,[data-a]'); if (!k) return; if (k.matches('input,select,textarea')) k.focus(); k.click(); }); }, true);
const star = el => { if (el) { document.querySelectorAll('[data-vt]').forEach(e => { e.style.viewTransitionName = ''; delete e.dataset.vt; }); el.style.viewTransitionName = 'vedette'; el.dataset.vt = 1; } };
const DEPTH = { marche: 0, accueil: .5, catalogue: 1, residences: 1, reserver: 2, sejour: 2 }, depth = v => DEPTH[v] ?? 0;

/* Le prix défile jusqu'à sa nouvelle valeur. */
function rollTo(el, from, to) {
  const n = s => +s.replace(/[^\d,]/g, '').replace(',', '.'), a = n(from), b = n(to); if (calm.matches || !a || a === b || !isFinite(a + b) || /€/.test(to)) return; const t0 = performance.now(), f = new Intl.NumberFormat('fr-FR'); const step = t => { const k = Math.min(1, (t - t0) / 420), e = 1 - (1 - k) ** 3; if (!el.isConnected) return; el.textContent = k < 1 ? f.format(Math.round((a + (b - a) * e) / 5) * 5) + ' F' : to; if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
}

/* Fenêtre du bas : on la tire vers le bas pour la fermer ; un toucher à côté la ferme aussi. */
{ const d = $('#dlg'); let y0 = null, dy = 0, t0 = 0;
  d.addEventListener('pointerdown', e => { if (!mob() || !e.target.closest('.dh2') || e.target.closest('button')) return; y0 = e.clientY; dy = 0; t0 = e.timeStamp; d.classList.add('drag'); d.setPointerCapture(e.pointerId); });
  d.addEventListener('pointermove', e => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); d.style.setProperty('--pull', dy + 'px'); });
  const end = e => { if (y0 === null) return; y0 = null; d.classList.remove('drag'); if (dy > 110 || dy > 30 && dy / (e.timeStamp - t0) > .5) closeM(); d.style.removeProperty('--pull'); }; d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
  d.addEventListener('click', e => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right || e.clientY > r.bottom) { if (!$('canvas.sign,input[type=file],textarea', d)) closeM(); } }); }
let busyT, busyN = 0; const busy = on => { busyN += on ? 1 : -1; clearTimeout(busyT); if (busyN > 0) busyT = setTimeout(() => document.documentElement.classList.add('busy'), 220); else document.documentElement.classList.remove('busy'); };

/* Menu latéral du gérant sur grand écran */
const GROUPS = [['Chaque jour', ['g-jour', 'g-planning', 'g-reservations', 'g-residences', 'g-messages']], ['Parc', ['g-flotte', 'g-gps', 'g-amendes', 'g-reseau', 'g-registre']], ['Personnes', ['g-clients', 'g-chauffeurs', 'g-proprio']], ['Gestion', ['g-tarifs', 'g-finances', 'g-abonnement', 'g-reglages']]];
const sideNav = () => { if (simple()) return sSide(); const T = tabs(); return `<aside class="side" aria-label="Gestion">${GROUPS.map(([t, k]) => { const L = k.map(x => T.find(y => y[0] === x)).filter(Boolean); return L.length ? `<small>${t}</small>${L.map(([v, l]) => `<button data-a="go" data-v="${v}"${S.view === v ? ' aria-current="page"' : ''}>${ic(TI[v] || 'check')}${l}</button>`).join('')}` : ''; }).join('')}${DEMO || S.st.multi ? `<small>Affichage</small><button data-a="modeS" data-on="1">${ic('check')}Mode simple</button>` : ''}</aside>`; };
