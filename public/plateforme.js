'use strict';
{
  const $ = s => document.querySelector(s), d = $('#dlg'), T = $('#toast'); let tt, busy = false;
  const toast = m => { T.textContent = m; T.className = 'on bad'; if (d.open) d.append(T); else document.body.append(T); clearTimeout(tt); tt = setTimeout(() => T.className = '', 6000); };
  const open = (t, h) => { d.innerHTML = `<div class="dh2"><h3>${t}</h3><button data-close>Fermer</button></div><div class="db">${h}</div>`; if (!d.open) d.showModal(); };
  document.addEventListener('click', e => { if (e.target.closest('[data-close]') || e.target === d) d.close(); }); d.addEventListener('close', () => document.body.append(T));
  Vitrine.use(open, async (action, p) => { if (busy) return; busy = true; try { const r = await fetch('/plateforme/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, p }) }), j = await r.json(); if (!r.ok) throw new Error(j.error); location.href = j.result.url; } catch (e) { toast(e instanceof TypeError ? 'Connexion perdue. Réessayez.' : e.message); } finally { busy = false; } });
  fetch('/plateforme/api').then(r => r.json()).then(st => { document.title = st.site.brand || st.site.title; $('#app').innerHTML = Vitrine.html(st); }).catch(() => { $('#app').innerHTML = '<p class="wait">Le service ne répond pas. Rechargez la page dans un instant.</p>'; });
}
