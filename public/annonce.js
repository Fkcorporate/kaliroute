'use strict';
document.querySelectorAll('[data-dessin]').forEach(e => { const o = JSON.parse(e.dataset.dessin); e.outerHTML = e.dataset.k === 'h' ? Dessin.home({ ...o, photos: [] }) : Dessin.car(o); });
{
  const d = document.querySelector('#dlg'), t = document.querySelector('#toast'); let T; const say = (m, b) => { t.textContent = m; t.className = 'on' + (b ? ' bad' : ''); if (d.open) d.append(t); else document.body.append(t); clearTimeout(T); T = setTimeout(() => t.className = '', 5000); };
  document.addEventListener('click', e => { if (e.target.closest('[data-rep]')) d.showModal(); else if (e.target.closest('[data-close]') || e.target === d) d.close(); });
  const f = d && d.querySelector('form'); if (f) f.addEventListener('submit', async e => { e.preventDefault(); const b = f.querySelector('button'); b.disabled = true; try { const r = await fetch('/marche/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'report', p: { ...Object.fromEntries(new FormData(f)), slug: f.dataset.slug, id: f.dataset.id } }) }), j = await r.json(); if (!r.ok) throw new Error(j.error); f.reset(); d.close(); say('Merci. Nous vérifions cette annonce.'); } catch (x) { say(x instanceof TypeError ? 'Connexion perdue. Réessayez.' : x.message, true); } finally { b.disabled = false; } });
}
/* Favori : gardé sur l'appareil, et sur le compte si la personne est connectée. */
{
  const b = document.querySelector('[data-fav]'), K = 'favoris', get = () => { try { const x = JSON.parse(localStorage.getItem(K)); return x && Array.isArray(x.l) ? x : { u: '', l: [] }; } catch (e) { return { u: '', l: [] }; } };
  if (b) { const k = b.dataset.fav, show = () => { const on = get().l.includes(k); b.textContent = on ? 'Retirer des favoris' : 'Ajouter aux favoris'; b.setAttribute('aria-pressed', on); }; show();
    b.addEventListener('click', () => { const f = get(), on = f.l.includes(k); f.l = on ? f.l.filter(x => x !== k) : [...f.l, k].slice(-100); try { localStorage.setItem(K, JSON.stringify(f)); } catch (e) { return; } show(); if (f.u) fetch('/marche/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'fav', p: on ? { del: k } : { add: [k] } }) }).catch(() => { }); }); }
}
