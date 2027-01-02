/* Lecture de la zone codée des cartes (3 lignes de 30), des passeports (2 de 44) et des titres (2 de 36), selon la norme OACI 9303.
   Chaque champ important porte un chiffre de contrôle : une lettre mal lue ou modifiée se voit. */
'use strict';
const V = c => c === '<' ? 0 : c >= '0' && c <= '9' ? +c : c.charCodeAt(0) - 55, sum = s => [...s].reduce((a, c, i) => a + V(c) * [7, 3, 1][i % 3], 0) % 10;
const num = s => s.replace(/[OQD]/g, '0').replace(/[IL]/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/B/g, '8').replace(/G/g, '6'), let_ = s => s.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B').replace(/2/g, 'Z').replace(/6/g, 'G');
const date = (s, past) => { if (!/^\d{6}$/.test(s)) return ''; const y = +s.slice(0, 2), now = new Date().getUTCFullYear() % 100, c = past ? y > now ? 1900 : 2000 : 2000, m = s.slice(2, 4), d = s.slice(4, 6), D = new Date(Date.UTC(c + y, +m - 1, +d)); return D.getUTCMonth() + 1 === +m && D.getUTCDate() === +d ? `${c + y}-${m}-${d}` : ''; };
const name = s => { const [a, ...b] = let_(s).replace(/<+$/, '').split('<<'), c = x => String(x || '').replace(/</g, ' ').trim(); return { last: c(a), first: c(b.join('<')) }; };
function build(kind, doc, dc, birth, bc, exp, ec, nat, nm, all, ac) {
  birth = num(birth); exp = num(exp); [dc, bc, ec, ac] = [dc, bc, ec, ac].map(num); const fix = [doc, num(doc), doc.slice(0, 2) + num(doc.slice(2)), doc.slice(0, 1) + num(doc.slice(1))].find(x => String(sum(x)) === dc), okB = String(sum(birth)) === bc, okE = String(sum(exp)) === ec, b = date(birth, true), e = date(exp, false); if (!fix || !okB || !okE || !b || !e) return null;
  return { kind, number: fix.replace(/<+$/, ''), birth: b, exp: e, nat: let_(nat).replace(/</g, ''), ...name(nm), whole: String(sum(all(fix, birth, exp))) === ac };
}
function parse(text) {
  const L = String(text).split('\n').map(l => l.toUpperCase().replace(/[«‹]/g, '<').replace(/[^A-Z0-9<]/g, '')).filter(l => l.length >= 24), fit = (l, n) => l.length > n ? [l.slice(0, n), l.slice(l.length - n)] : [l.padEnd(n, '<')];
  for (let i = 0; i + 1 < L.length; i++) {
    if (Math.abs(L[i].length - 44) <= 3 && Math.abs(L[i + 1].length - 44) <= 3) for (const a of fit(L[i], 44)) for (const b of fit(L[i + 1], 44)) if (/^[PV]/.test(a)) { const r = build('passeport', b.slice(0, 9), b[9], b.slice(13, 19), b[19], b.slice(21, 27), b[27], b.slice(10, 13), a.slice(5), (d, x, e) => d + num(b[9]) + x + num(b[19]) + e + num(b[27]) + b.slice(28, 43), b[43]); if (r) return r; }
    if (Math.abs(L[i].length - 36) <= 2 && Math.abs(L[i + 1].length - 36) <= 2) for (const a of fit(L[i], 36)) for (const b of fit(L[i + 1], 36)) { const r = build('titre', b.slice(0, 9), b[9], b.slice(13, 19), b[19], b.slice(21, 27), b[27], b.slice(10, 13), a.slice(5), (d, x, e) => d + num(b[9]) + x + num(b[19]) + e + num(b[27]) + b.slice(28, 35), b[35]); if (r) return r; }
    if (i + 2 < L.length && [0, 1, 2].every(j => Math.abs(L[i + j].length - 30) <= 3)) for (const a of fit(L[i], 30)) for (const b of fit(L[i + 1], 30)) for (const c of fit(L[i + 2], 30)) { const r = build('carte', a.slice(5, 14), a[14], b.slice(0, 6), b[6], b.slice(8, 14), b[14], b.slice(15, 18), c, (d, x, e) => d + num(a[14]) + a.slice(15, 30) + x + num(b[6]) + e + num(b[14]) + b.slice(18, 29), b[29]); if (r) return r; }
  } return null;
}
module.exports = { parse, sum };
