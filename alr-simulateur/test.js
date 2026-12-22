/* node test.js : vérifie que chaque bloc est réalisable et sûr sur le trajet conseillé. */
global.Echo = require('./echo.js'); const { BLOCS: B, onde } = require('./blocs.js');
let ko = 0; const dit = (ok, m) => { if (!ok) ko++; console.log((ok ? 'ok   ' : 'ECHEC ') + m); };
for (const b of B) {
  const o = b.opt || {}, sonde = { x: o.x || 0, y: o.y || 0, rot: 0, tilt: o.tilt || 0 }, etat = { sonde, prof: b.prof, depots: [], pouls: 0.5, pression: 0 };
  const t0 = performance.now(), im = Echo.rendre(b, etat), ms = performance.now() - t0;
  const nonVus = b.vu.filter(id => { const s = im.stats.find(s => s.sh.id === id); return !s || s.n < 12; });
  dit(!nonVus.length, `${b.id} : repères visibles ${nonVus} (${ms.toFixed(0)} ms)`);
  dit(Echo.qualite(b, sonde) === 100, `${b.id} : coupe optimale notée 100`);
  for (let [x, z, ml] of b.aiguille.pointes) {
    z += onde(x, sonde.y);
    const h = Echo.largeur(b) / 2 + 2 - b.aiguille.cote * x, n = { dedans: true, cote: b.aiguille.cote, ang: Math.atan2(z, h), len: Math.hypot(z, h), pose: sonde };
    const touche = new Set(); for (let d = 0; d <= n.len; d += 0.25) { const l = Echo.ou(b, Echo.pointAiguille(b, n, d), etat); if (l && ['os', 'plevre', 'perit', 'artere', 'veine', 'nerf', 'racine'].includes(l.t)) touche.add(l.n); }
    dit(!touche.size, `${b.id} : trajet ${Math.round(n.ang * 57.3)}° sans danger ${[...touche]}`);
    const r = Echo.injecter(b, etat.depots, Echo.pointAiguille(b, n, n.len), ml, etat);
    dit(!(r.lieu && !r.plan), `${b.id} : pointe bien placée ${r.lieu ? r.lieu.n : ''} ${r.plan || ''}`);
  }
  const c = Echo.couverture(b, etat.depots, etat);
  dit(c.every(k => k.c >= 0.6), `${b.id} : couverture ${c.map(k => k.n + ' ' + Math.round(k.c * 100) + '%').join(', ')}`);
}
console.log(ko ? ko + ' échec(s)' : 'Tout est bon'); process.exit(ko ? 1 : 0);
