'use strict';
document.querySelectorAll('[data-dessin]').forEach(e => { const o = JSON.parse(e.dataset.dessin); e.outerHTML = e.dataset.k === 'h' ? Dessin.home({ ...o, photos: [] }) : Dessin.car(o); });
{
  const d = document.querySelector('#dlg'), t = document.querySelector('#toast'); let T; const say = (m, b) => { t.textContent = m; t.className = 'on' + (b ? ' bad' : ''); if (d.open) d.append(t); else document.body.append(t); clearTimeout(T); T = setTimeout(() => t.className = '', 5000); };
  document.addEventListener('click', e => { if (e.target.closest('[data-rep]')) d.showModal(); else if (e.target.closest('[data-close]') || e.target === d) d.close(); });
  const f = d && d.querySelector('form'); if (f) f.addEventListener('submit', async e => { e.preventDefault(); const b = f.querySelector('button'); b.disabled = true; try { const r = await fetch('/marche/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'report', p: { ...Object.fromEntries(new FormData(f)), slug: f.dataset.slug, id: f.dataset.id } }) }), j = await r.json(); if (!r.ok) throw new Error(j.error); f.reset(); d.close(); say('Merci. Nous vérifions cette annonce.'); } catch (x) { say(x instanceof TypeError ? 'Connexion perdue. Réessayez.' : x.message, true); } finally { b.disabled = false; } });
}
