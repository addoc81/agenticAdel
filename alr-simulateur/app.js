{
const $ = (q, r = document) => r.querySelector(q), vue = $('#vue'), DEG = 57.296, clamp = Echo.clamp;
const liste = a => `<ul>${a.map(x => `<li>${x}</li>`).join('')}</ul>`;
const stock = { lire(k, d) { try { return JSON.parse(localStorage.getItem('alr-' + k)) ?? d; } catch { return d; } }, ecrire(k, v) { try { localStorage.setItem('alr-' + k, JSON.stringify(v)); } catch { /* stockage indisponible */ } } };
const PRODUITS = [
  { n: 'Ropivacaïne 2 mg/mL', c: 2, max: 3 }, { n: 'Ropivacaïne 3,75 mg/mL (diluée)', c: 3.75, max: 3 }, { n: 'Ropivacaïne 7,5 mg/mL', c: 7.5, max: 3 },
  { n: 'Lidocaïne adrénalinée 10 mg/mL', c: 10, max: 7 }, { n: 'Mépivacaïne 15 mg/mL', c: 15, max: 5 },
];
const COUL = { nerf: '#ffd257', racine: '#ffd257', artere: '#ff7b72', veine: '#83aeff', os: '#ffffff', plevre: '#7ff0ff', perit: '#7ff0ff', muscle: '#f3b3a6', tendon: '#f4efcf', fascia: '#5fe3d3' };
const fr = (x, d = 0) => x.toLocaleString('fr-FR', { maximumFractionDigits: d });

// ---------- Affichage de l'image d'écho sur un canvas ----------
const tampon = document.createElement('canvas'); tampon.width = Echo.NR; tampon.height = Echo.NS;
const HAUT = Echo.R_CONVEXE * (1 - Math.cos(Echo.DEMI_ANGLE)), luts = {};
const taille = (b, prof) => b.convexe ? [Echo.R_CONVEXE + prof, prof + HAUT] : [40, prof];
function secteur(im, b, prof, w, h) {
  const k = [prof, w, h].join(); let L = luts[k];
  if (!L) {
    L = luts[k] = new Int32Array(w * h); const [mw, mh] = taille(b, prof);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x / w - 0.5) * mw, z = y / h * mh - HAUT + Echo.R_CONVEXE, i = (Math.atan2(u, z) / Echo.DEMI_ANGLE + 1) / 2 * (Echo.NR - 1), s = (Math.hypot(u, z) - Echo.R_CONVEXE) / prof * Echo.NS;
      L[y * w + x] = i >= 0 && i <= Echo.NR - 1 && s >= 0 && s < Echo.NS ? ((s | 0) * Echo.NR + Math.round(i)) * 4 : -1;
    }
  }
  const o = new ImageData(w, h), d = o.data, a = im.rgba;
  for (let p = 0, q = 0; p < L.length; p++, q += 4) { const j = L[p]; if (j >= 0) { d[q] = a[j]; d[q + 1] = a[j + 1]; d[q + 2] = a[j + 2]; d[q + 3] = 255; } }
  return o;
}
const tampon2 = document.createElement('canvas');
function afficher(cv, im, b, prof) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, [mw, mh] = taille(b, prof), k = Math.min(W / mw, H / mh), w = mw * k, h = mh * k, x0 = (W - w) / 2;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  if (b.convexe) { const e = Math.min(1, 620 / w), tw = Math.round(w * e), th = Math.round(h * e); tampon2.width = tw; tampon2.height = th; tampon2.getContext('2d').putImageData(secteur(im, b, prof, tw, th), 0, 0); g.drawImage(tampon2, x0, 0, w, h); }
  else { tampon.getContext('2d').putImageData(new ImageData(im.rgba, Echo.NR, Echo.NS), 0, 0); g.drawImage(tampon, x0, 0, w, h); }
  const px = (u, z) => [x0 + w / 2 + u * k, (z + (b.convexe ? HAUT : 0)) * k];
  const ray = (i, s) => { const z = s / Echo.NS * prof; if (!b.convexe) return px((i / (Echo.NR - 1) - 0.5) * 40, z); const t = (i / (Echo.NR - 1) * 2 - 1) * Echo.DEMI_ANGLE; return px((Echo.R_CONVEXE + z) * Math.sin(t), (Echo.R_CONVEXE + z) * Math.cos(t) - Echo.R_CONVEXE); };
  return { g, W, H, x0, w, h, k, px, ray };
}
function annoter(A, im, r) {
  const { g, x0, w, h } = A, fs = clamp(w / 34, 10.5 * r, 15 * r), vus = new Set(), L = [];
  g.font = `600 ${fs}px Montserrat, system-ui, sans-serif`; g.textBaseline = 'middle';
  for (const s of [...im.stats].sort((a, c) => c.n - a.n)) {
    if (s.n < 14 || vus.has(s.sh.n)) continue; vus.add(s.sh.n);
    const [x, y] = A.ray(s.i, s.s), petit = !['muscle', 'os', 'plevre', 'perit', 'fascia'].includes(s.sh.t), lt = g.measureText(s.sh.n).width;
    let tx = x - lt / 2; let dy = s.sh.t === 'os' || s.sh.t === 'plevre' ? fs * 1.6 : 0; if (petit) { const g1 = x - lt - 4.2 * fs, d1 = x + 4.2 * fs, gOk = g1 > x0 + 4 * r, dOk = d1 + lt < x0 + w - 4 * r; tx = x < x0 + w / 2 ? g1 : d1; if (!(x < x0 + w / 2 ? gOk : dOk)) dy = -3 * fs; }
    if (s.sh.t === 'fascia') tx = s.i > Echo.NR * 0.75 ? x0 + w - lt - 8 * r : x0 + 8 * r;
    L.push({ s, x, y: y + dy, oy: y, petit, lt, tx: clamp(tx, x0 + 4 * r, x0 + w - lt - 4 * r) });
  }
  L.sort((a, c) => a.y - c.y); const poses = [];
  for (const l of L) {
    l.ty = l.y; let tour = 0;
    while (tour++ < 30) { const c = poses.find(p => Math.abs(p.ty - l.ty) < fs * 1.25 && l.tx < p.tx + p.lt + 6 && p.tx < l.tx + l.lt + 6); if (!c) break; l.ty = c.ty + fs * 1.3; }
    l.ty = Math.min(l.ty, h - fs * 0.7); poses.push(l);
    const c = COUL[l.s.sh.t];
    if (l.petit) { g.strokeStyle = c; g.lineWidth = 1.2 * r; g.beginPath(); g.moveTo(l.tx > l.x ? l.tx - 3 : l.tx + l.lt < l.x ? l.tx + l.lt + 3 : l.x, l.ty); g.lineTo(l.x, l.oy); g.stroke(); g.fillStyle = c; g.beginPath(); g.arc(l.x, l.oy, 2.4 * r, 0, 7); g.fill(); }
    g.lineWidth = 3.5 * r; g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineJoin = 'round'; g.strokeText(l.s.sh.n, l.tx, l.ty); g.fillStyle = c; g.fillText(l.s.sh.n, l.tx, l.ty);
  }
}
const sondeIdeale = b => ({ x: 0, y: 0, rot: 0, tilt: 0, ...(b.opt || {}) });
function trajet(A, b, r) {      // trajet d'aiguille conseillé, en pointillés
  const p = sondeIdeale(b), g = A.g; g.save(); g.setLineDash([7 * r, 6 * r]); g.strokeStyle = '#19C3B1'; g.fillStyle = '#19C3B1'; g.lineWidth = 2.2 * r;
  for (const [x, z] of b.aiguille.pointes) { const Z = z + onde(x, p.y), a = A.px(b.aiguille.cote * (Echo.largeur(b) / 2 + 2), 0), t = A.px(x, Z); g.beginPath(); g.moveTo(...a); g.lineTo(...t); g.stroke(); g.beginPath(); g.arc(t[0], t[1], 4.5 * r, 0, 7); g.fill(); }
  g.restore();
}
function cotes(A, b, p, r) {
  const { g, x0, w } = A; g.font = `600 ${11.5 * r}px Montserrat, system-ui, sans-serif`; g.textBaseline = 'top'; const [a, z] = b.axes[0];
  g.lineWidth = 3 * r; g.strokeStyle = 'rgba(0,0,0,.8)'; g.fillStyle = '#fff'; g.beginPath(); g.arc(x0 + 10 * r, 12 * r, 4 * r, 0, 7); g.fillStyle = '#19C3B1'; g.fill(); g.fillStyle = '#fff';
  const l = g.measureText(z).width; if (Math.abs(p.rot) < 0.8) { g.strokeText(a, x0 + 19 * r, 6 * r); g.fillText(a, x0 + 19 * r, 6 * r); g.strokeText(z, x0 + w - l - 8 * r, 6 * r); g.fillText(z, x0 + w - l - 8 * r, 6 * r); }
}
function caler(cv, b, prof, maxH) {
  const r = Math.min(2, devicePixelRatio || 1), W = cv.parentElement.clientWidth, [mw, mh] = taille(b, prof), H = Math.min(maxH || 1e9, W * mh / mw);
  const a = Math.round(W * r), h = Math.round(H * r); if (cv.width !== a || cv.height !== h) { cv.width = a; cv.height = h; cv.style.height = H + 'px'; } return r;
}
function vignette(cv, b, legende) {
  const p = sondeIdeale(b), im = Echo.rendre(b, { sonde: p, prof: b.prof, depots: [], pouls: 0.4, teinte: legende }), r = caler(cv, b, b.prof), A = afficher(cv, im, b, b.prof);
  if (legende) { trajet(A, b, r); annoter(A, im, r); } if (legende !== null) cotes(A, b, p, r);
}

// ---------- Accueil ----------
let arret = () => {};
function accueil() {
  $('#fil').innerHTML = ''; const best = stock.lire('scores', {}), groupes = [...new Set(BLOCS.map(b => b.groupe))];
  vue.innerHTML = `<section class="intro"><div><h1>Simulateur d'ALR échoguidée</h1><p>Votre souris est la sonde, votre clavier tient l'aiguille. Lisez la fiche du bloc, trouvez la coupe, puis ponctionnez.</p><p class="legere">13 blocs, dont les 7 du « Plan A » de RA-UK, à maîtriser en premier.</p><a class="bouton" href="#fiche-femoral">Commencer par le bloc fémoral</a></div><div class="ecran"><canvas id="demo" aria-label="Échographie simulée du creux fémoral"></canvas></div></section>`
    + groupes.map(g => `<section class="groupe"><h2>${g}</h2><div class="grille">${BLOCS.filter(b => b.groupe === g).map(b => `<a class="carte" href="#fiche-${b.id}"><div class="vig"><canvas data-b="${b.id}"></canvas></div><div class="ct"><h3>${b.nom}</h3><p>${b.fiche.resume}</p><p class="etat">${b.planA ? '<span class="pa">Plan A</span>' : ''}${best[b.id] !== undefined ? `<span>Meilleur score : ${best[b.id]}/100</span>` : ''}</p></div></a>`).join('')}</div></section>`).join('');
  document.querySelectorAll('.vig canvas').forEach(cv => {
    const b = BLOCS.find(b => b.id === cv.dataset.b), im = Echo.rendre(b, { sonde: sondeIdeale(b), prof: b.prof, depots: [], pouls: 0.4 }), [mw, mh] = taille(b, b.prof);
    const W = cv.parentElement.clientWidth * 1.5; cv.width = W; cv.height = W * mh / mw; afficher(cv, im, b, b.prof);
  });
  const b = BLOCS.find(b => b.id === 'femoral'), cv = $('#demo'); let id, t0 = 0; const calme = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const f = t => { if (t - t0 > 40) { t0 = t; const s = t / 1000, p = { x: 7 + (calme ? 0 : 4 * Math.sin(s * 0.5)), y: calme ? 0 : 5 * Math.sin(s * 0.33), rot: 0, tilt: 0 }; const im = Echo.rendre(b, { sonde: p, prof: 40, depots: [], pouls: pouls(s), resp: Math.sin(s * 1.6), doppler: true, teinte: true }); const r = caler(cv, b, 40), A = afficher(cv, im, b, 40); annoter(A, im, r); } if (!calme) id = requestAnimationFrame(f); };
  id = requestAnimationFrame(t => { t0 = -99; f(t); }); arret = () => cancelAnimationFrame(id);
}
const pouls = s => { const p = s * 1.15 % 1; return p < 0.14 ? p / 0.14 : Math.exp(-(p - 0.14) * 5); };

// ---------- Fiche ----------
const choix = (b, courant) => `<label class="choix">Bloc <select id="choix">${BLOCS.map(x => `<option value="${x.id}" ${x === b ? 'selected' : ''}>${x.nom}</option>`).join('')}</select></label>`;
function brancherChoix(pre) { $('#choix').onchange = e => location.hash = pre + e.target.value; }
function fiche(b) {
  const f = b.fiche; $('#fil').innerHTML = choix(b); brancherChoix('fiche-');
  vue.innerHTML = `<section class="tete"><div><p class="legere">${b.groupe}</p><h1>${b.nom}</h1><p>${f.resume}</p></div><a class="bouton" href="#simulateur-${b.id}">Lancer la simulation</a></section>
  <section class="planche"><figure><div class="ecran"><canvas id="ref"></canvas></div><figcaption><button id="leg" class="sec" aria-pressed="true">Masquer les légendes</button><span>En pointillés : trajet d'aiguille conseillé.</span></figcaption></figure>
  <figure>${svgCorps(b, dessinSonde(b, sondeIdeale(b)), 'cf')}<figcaption><span>Position de la sonde. Le point vert correspond au bord gauche de l'écran.</span></figcaption></figure></section>
  <section class="retenir"><h2>À retenir</h2><p>${f.retenir}</p></section>
  <section class="fiche">
    <div><h2>Technique pas à pas</h2><ol>${f.etapes.map(x => `<li>${x}</li>`).join('')}</ol></div>
    <div><h2>Matériel et installation</h2><dl><dt>Position</dt><dd>${f.position}</dd><dt>Sonde</dt><dd>${f.sonde}</dd><dt>Profondeur</dt><dd>${f.profondeur}</dd><dt>Aiguille</dt><dd>${f.aig}</dd><dt>Volume</dt><dd>${f.volume}</dd></dl></div>
    <div><h2>Indications</h2>${liste(f.indications)}<h2>Territoire</h2><p>${f.territoire}</p></div>
    <div><h2>Complications</h2>${liste(f.complications)}<h2>Contre-indications et prudence</h2><p>${f.ci}</p><p class="legere">Communes à toute ALR : refus du patient, infection au point de ponction, allergie à l'anesthésique local. Traitement antithrombotique : appliquer les recommandations en vigueur.</p></div>
    <div class="large"><h2>Pièges et astuces</h2>${liste(f.pieges)}</div>
  </section><p class="centre"><a class="bouton" href="#simulateur-${b.id}">Lancer la simulation</a></p>`;
  let leg = true; const d = () => vignette($('#ref'), b, leg); d(); document.fonts?.ready.then(() => $('#ref') && d());
  $('#leg').onclick = e => { leg = !leg; e.target.textContent = leg ? 'Masquer les légendes' : 'Afficher les légendes'; e.target.setAttribute('aria-pressed', leg); d(); };
  addEventListener('resize', d); arret = () => removeEventListener('resize', d);
}

// ---------- Simulateur ----------
const TOUCHES = [
  ['Sonde', [['fixe', 'Clic', 'Fixer / libérer'], ['rot-', 'A', 'Tourner à gauche', 1], ['rot+', 'E', 'Tourner à droite', 1], ['tilt-', 'Z', 'Basculer', 1], ['tilt+', 'S', 'Basculer (inverse)', 1], ['press', 'P', 'Comprimer']]],
  ['Aiguille', [['aig', 'N', 'Insérer / retirer'], ['cote', 'X', 'Changer de côté'], ['plan', 'O', 'Dans / hors plan'], ['len+', '↑', 'Avancer', 1], ['len-', '↓', 'Reculer', 1], ['ang-', '←', 'Angle moins raide', 1], ['ang+', '→', 'Angle plus raide', 1]]],
  ['Injection', [['asp', 'R', 'Aspirer'], ['inj', 'Espace', 'Injecter (maintenir)', 1]]],
  ['Échographe', [['dop', 'C', 'Doppler couleur'], ['prof-', '−', 'Moins profond'], ['prof+', '+', 'Plus profond'], ['gain-', 'G', 'Gain moins', 1], ['gain+', 'H', 'Gain plus', 1], ['leg', 'L', 'Légendes']]],
];
const CLES = { a: 'rot-', e: 'rot+', z: 'tilt-', s: 'tilt+', p: 'press', n: 'aig', x: 'cote', o: 'plan', arrowup: 'len+', arrowdown: 'len-', arrowleft: 'ang-', arrowright: 'ang+', r: 'asp', ' ': 'inj', c: 'dop', '-': 'prof-', '+': 'prof+', '=': 'prof+', g: 'gain-', h: 'gain+', l: 'leg', enter: 'fin', f: 'fiche' };
const CONTINU = new Set(TOUCHES.flatMap(g => g[1]).filter(t => t[3]).map(t => t[0]));
const DANGER = { artere: ['Ponction artérielle', 20], veine: ['Ponction veineuse', 15], nerf: ['Contact ou ponction nerveuse', 20], racine: ['Contact ou ponction nerveuse', 20], plevre: ['Effraction pleurale : risque de pneumothorax', 35], perit: ['Effraction péritonéale', 25] };

function simulateur(b) {
  const f = b.fiche, sg = () => Math.random() < 0.5 ? -1 : 1, al = (a, c) => sg() * (a + Math.random() * (c - a));
  let mode = stock.lire('mode', 'app'), etat, st, actif = new Set(), raf, der = 0, decal = null, dernierSouris = null, fini = false;
  $('#fil').innerHTML = choix(b) + `<a href="#fiche-${b.id}">Voir la fiche</a>`; brancherChoix('simulateur-');
  vue.innerHTML = `<section class="sim"><h1 class="sr">Simulation : ${b.nom}</h1>
    <div class="colA"><div class="ecran" id="ec"><canvas id="echo" aria-label="Image d'échographie simulée"></canvas><div id="puces"></div></div><p id="coach" role="status" aria-live="polite"></p>
      <div class="mesures"><div id="mq"><span>Qualité de coupe</span><b id="q"></b><i><u id="qb"></u></i></div><div><span>Volume injecté</span><b id="v"></b><i><u id="vb"></u></i></div><div><span>Dose / maximum</span><b id="do"></b><i><u id="db"></u></i></div></div></div>
    <div class="colB"><div class="pad">${svgCorps(b, '', 'pad')}<p id="tenue"></p></div>
      <div class="reglages"><div class="seg" role="group" aria-label="Mode"><button data-m="app">Apprentissage</button><button data-m="exa">Examen</button></div>
      <label>Produit <select id="produit">${PRODUITS.map((p, i) => `<option value="${i}">${p.n}</option>`).join('')}</select></label><label>Poids (kg) <input id="poids" type="number" inputmode="numeric" min="30" max="200"></label></div>
      <div class="actions"><button class="bouton" id="fin">Terminer et noter <kbd>Entrée</kbd></button><button class="sec" id="reset">Recommencer</button></div>
      <h2>Journal du geste</h2><ol id="journal"></ol></div>
    <div class="clavier">${TOUCHES.map(([t, l]) => `<div><h2>${t}</h2>${l.map(([a, k, n]) => `<button data-a="${a}" ${['press', 'dop', 'leg', 'fixe', 'aig'].includes(a) ? 'aria-pressed="false"' : ''}><kbd>${k}</kbd>${n}</button>`).join('')}</div>`).join('')}</div>
  </section><dialog id="dlg"></dialog>`;
  const cv = $('#echo'), pad = $('#pad'), dlg = $('#dlg'), poids = $('#poids'), produit = $('#produit');
  poids.value = stock.lire('poids', 70); produit.value = stock.lire('produit', 1);
  const kg = () => clamp(+poids.value || 70, 30, 200), prod = () => PRODUITS[+produit.value] || PRODUITS[1];
  poids.onchange = () => { poids.value = kg(); stock.ecrire('poids', kg()); }; produit.onchange = () => stock.ecrire('produit', +produit.value);

  function init() {
    etat = { sonde: { x: al(13, 20), y: al(14, 24), rot: al(0.25, 0.5), tilt: al(0.1, 0.2) }, prof: b.prof, gain: 1, depots: [], doppler: false, pression: 0, teinte: false, aig: { dedans: false, cote: b.aiguille.cote, ang: 0.6, len: 0, horsPlan: false, pose: null } };
    st = { fixe: false, vol: 0, iv: 0, inn: 0, im: 0, depuisAsp: 99, asp: false, incidents: [], qInj: null, dansId: null, leg: false, toxique: false, touches: 0, depasse: false, aide: false, msg: null }; fini = false; decal = null;
    $('#journal').innerHTML = '<li>Patient installé, asepsie faite, monitorage et voie veineuse en place.</li>'; appliquerMode();
  }
  const noter = (t, c = '') => { const l = document.createElement('li'); l.textContent = t; l.className = c; $('#journal').prepend(l); };
  const incident = (n, pts) => { const deja = st.incidents.some(i => i.n === n); if (!deja) st.incidents.push({ n, pts }); if (!deja || !/^Injection/.test(n)) noter(n, 'mal'); };
  function appliquerMode() { document.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', x.dataset.m === mode)); if (mode === 'exa') st.leg = false; $('[data-a=leg]').disabled = mode === 'exa'; $('#mq').hidden = mode === 'exa'; }
  document.querySelectorAll('[data-m]').forEach(x => x.onclick = () => { mode = x.dataset.m; stock.ecrire('mode', mode); init(); });

  function controlePointe(avant) {
    const n = etat.aig, X = Echo.pointAiguille(b, n, n.len), l = n.len > 1 ? Echo.ou(b, X, etat) : null, id = l && l.id;
    if (l && l.t === 'os') { n.len = avant.len; n.ang = avant.ang; if (st.dansId !== 'os') { noter('Contact osseux.'); st.dansId = 'os'; } return; }
    if (id !== st.dansId) { st.dansId = id; if (l && DANGER[l.t]) incident(`${DANGER[l.t][0]} (${l.n})`, DANGER[l.t][1]); }
  }
  function action(a) {
    const n = etat.aig; if (fini) return;
    if (a === 'fixe') { st.fixe = !st.fixe; decal = st.fixe ? null : dernierSouris && [etat.sonde.x - dernierSouris[0], etat.sonde.y - dernierSouris[1]]; }
    if (a === 'press') etat.pression = etat.pression ? 0 : 1;
    if (a === 'dop') etat.doppler = !etat.doppler;
    if (a === 'leg' && mode !== 'exa') { st.leg = !st.leg; st.aide = st.aide || st.leg; }
    if (a === 'prof+') etat.prof = Math.min(100, etat.prof + 5); if (a === 'prof-') etat.prof = Math.max(25, etat.prof - 5);
    if (a === 'aig') { if (n.dedans) { n.dedans = false; n.len = 0; st.dansId = null; noter('Aiguille retirée.'); } else { st.fixe = true; n.dedans = true; n.len = 3; n.pose = { ...etat.sonde }; n.ang = n.horsPlan ? 1 : 0.6; st.touches++; noter(`Ponction ${st.touches > 1 ? 'n° ' + st.touches + ' ' : ''}${n.horsPlan ? 'hors du plan' : 'dans le plan'}.`); } }
    if (a === 'cote') { if (n.dedans) noter("Retirez d'abord l'aiguille (N)."); else { n.cote *= -1; noter(`Abord par le côté ${b.axes[0][n.cote < 0 ? 0 : 1]}.`); } }
    if (a === 'plan') { if (n.dedans) noter("Retirez d'abord l'aiguille (N)."); else { n.horsPlan = !n.horsPlan; noter(n.horsPlan ? 'Technique hors du plan.' : 'Technique dans le plan.'); } }
    if (a === 'asp') { if (!n.dedans) return noter("Pas d'aiguille en place."); const l = Echo.ou(b, Echo.pointAiguille(b, n, n.len), etat), sang = l && Echo.VAISSEAUX[l.t]; st.depuisAsp = 0; noter(sang ? 'Aspiration : reflux de SANG. Reculez, ne pas injecter.' : 'Aspiration négative.', sang ? 'mal' : 'bien'); }
    if (a === 'fin') terminer(); if (a === 'fiche') location.hash = 'fiche-' + b.id;
  }
  function injecte(ml) {
    const n = etat.aig; if (!n.dedans || n.len < 4) { if (!st.vide) { st.vide = true; noter("Avancez l'aiguille avant d'injecter."); } return; }
    if (st.qInj === null) st.qInj = Echo.qualite(b, n.pose);
    if (st.depuisAsp > 5.2 && !st.oubli) { st.oubli = true; incident("Injection sans test d'aspiration (tous les 5 mL)", 10); }
    const X = Echo.pointAiguille(b, n, n.len), r = Echo.injecter(b, etat.depots, X, ml, etat), t = r.lieu && r.lieu.t; st.vol += ml; st.depuisAsp += ml;
    if (Echo.VAISSEAUX[t]) { st.iv += ml; incident('Injection INTRAVASCULAIRE', 30); if (st.iv > 2 && !st.toxique) { st.toxique = true; actif.clear(); lipides(); } }
    else if (Echo.NERFS[t]) { st.inn += ml; incident('Injection INTRANEURALE : résistance, paresthésie', 30); }
    else if (t === 'muscle' && !r.plan) { st.im += ml; if (st.im > 1 && !st.dimus) { st.dimus = true; noter(`Diffusion intramusculaire (${r.lieu.n}) : repositionnez la pointe.`, 'mal'); } }
    if (st.vol * prod().c > prod().max * kg() && !st.depasse) { st.depasse = true; incident('Dose maximale dépassée', 25); }
  }
  function ouvrir(h) { dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); }
  function lipides() {
    const k = kg(); ouvrir(`<h2>Toxicité systémique aux anesthésiques locaux</h2><p>Goût métallique, acouphènes, agitation, puis convulsions : la pointe était dans un vaisseau.</p><ol><li><b>Arrêtez l'injection</b>, appelez à l'aide, chariot d'urgence.</li><li>Oxygène 100 %, contrôle des voies aériennes (hypoxie et acidose aggravent la toxicité).</li><li>Convulsions : benzodiazépine. Évitez le propofol à forte dose si instabilité.</li><li><b>Émulsion lipidique à 20 %</b> : bolus 1,5 mL/kg, soit <b>${fr(1.5 * k)} mL</b> pour ${fr(k)} kg, puis 0,25 mL/kg/min, soit ${fr(0.25 * k, 1)} mL/min. Bolus répétable, dose cumulée maximale 12 mL/kg (${fr(12 * k)} mL).</li><li>Arrêt cardiaque : réanimation prolongée, adrénaline à petites doses (≤ 1 µg/kg), penser à l'assistance circulatoire.</li></ol><p class="legere">Schéma usuel ; appliquez la procédure de votre service.</p><button class="bouton" id="ok">J'ai compris</button>`);
    $('#ok').onclick = () => dlg.close();
  }
  function terminer() {
    if (fini) return; if (!st.vol) return noter("Rien n'a été injecté : le bloc n'est pas noté.");
    fini = true; actif.clear(); const cou = Echo.couverture(b, etat.depots, { ...etat, pouls: 0, pression: 0 }), moy = cou.reduce((s, c) => s + Math.min(1, c.c / 0.8), 0) / cou.length;
    const pC = Math.round(45 * moy), pI = Math.round(20 * (st.qInj || 0) / 100), perte = st.incidents.reduce((s, i) => s + i.pts, 0), pS = Math.max(0, 35 - perte), note = pC + pI + pS;
    const grave = st.iv > 0 || st.inn > 0 || st.incidents.some(i => /pleurale|péritonéale/.test(i.n)), reussi = moy > 0.75 && !grave;
    const best = stock.lire('scores', {}); if (best[b.id] === undefined || note > best[b.id]) { best[b.id] = note; stock.ecrire('scores', best); }
    ouvrir(`<h2>${reussi ? 'Bloc réussi' : grave ? 'Geste dangereux' : 'Bloc incomplet'}</h2><p class="note"><b>${note}</b>/100</p>
      <div class="bilan">${[['Diffusion autour de la cible', pC, 45], ['Sécurité', pS, 35], ['Qualité de la coupe', pI, 20]].map(([n, p, m]) => `<div><span>${n}</span><b>${p}/${m}</b><i><u style="width:${p / m * 100}%"></u></i></div>`).join('')}</div>
      <h3>Cibles</h3>${liste(cou.map(c => `${c.n} : ${Math.round(c.c * 100)} % ${c.c >= 0.6 ? '(imprégnée)' : '(insuffisant)'}`))}
      <h3>Incidents</h3>${st.incidents.length ? liste(st.incidents.map(i => `${i.n} (−${i.pts})`)) : '<p>Aucun incident.</p>'}
      <p>${fr(st.vol, 1)} mL de ${prod().n.replace(/^./, c => c.toLowerCase())}, soit ${fr(st.vol * prod().c)} mg pour un maximum indicatif de ${fr(prod().max * kg())} mg.</p>
      <p><b>À retenir.</b> ${f.retenir}</p><div class="actions"><button class="bouton" id="re">Recommencer</button><a class="lien" href="#fiche-${b.id}">Relire la fiche</a><a class="lien" href="#accueil">Autres blocs</a></div>`);
    $('#re').onclick = () => { fini = false; dlg.close(); document.activeElement?.blur?.(); init(); }; dlg.onclose = () => { if (fini) { noter('Séance terminée. « Recommencer » pour un nouvel essai.'); } };
  }
  $('#fin').onclick = () => action('fin'); $('#reset').onclick = init;

  // --- conseils en mode apprentissage ---
  function conseil() {
    const p = etat.sonde, o = sondeIdeale(b), n = etat.aig, q = Echo.qualite(b, p), [ax, ay] = b.axes;
    if (st.toxique) return 'Situation critique simulée. Terminez la séance pour voir le bilan, ou recommencez.';
    if (mode === 'exa') return n.dedans ? 'Mode examen : gérez seul la ponction, puis Entrée pour être noté.' : 'Mode examen : trouvez la coupe et réalisez le bloc sans aide.';
    if (!n.dedans) {
      if (q >= 75) return st.fixe ? `Belle coupe. Insérez l'aiguille avec N, côté ${ax[n.cote < 0 ? 0 : 1]}${n.cote !== b.aiguille.cote ? ' (ici, le côté conseillé est l\'autre : X)' : ''}.` : 'Bonne coupe ! Cliquez pour fixer la sonde. (L affiche les légendes, C le Doppler.)';
      const dx = p.x - o.x, dy = p.y - o.y, m = [];
      if (Math.abs(dy) > (b.tol || [4, 9])[1]) m.push(`glissez côté ${ay[dy > 0 ? 0 : 1]}`); if (Math.abs(dx) > (b.tol || [4, 9])[0]) m.push(`glissez côté ${ax[dx > 0 ? 0 : 1]}`);
      if (!m.length && Math.abs(p.rot) > 0.17) m.push(`tournez la sonde (${p.rot > 0 ? 'A' : 'E'})`); if (!m.length && Math.abs(p.tilt - o.tilt) > 0.08) m.push(`basculez la sonde (${p.tilt > o.tilt ? 'Z' : 'S'}) : les nerfs brillent quand le faisceau leur est perpendiculaire`);
      return `Cherchez la coupe${st.fixe ? ' (sonde fixée : cliquez pour la libérer)' : ''} : ${m.join(' et ') || 'affinez la position'}.`;
    }
    const [, v] = Echo.versSonde(p, Echo.pointAiguille(b, n, n.len)); if (Math.abs(v) > 1.5 && !n.horsPlan) return "La pointe n'est plus dans le plan de coupe : n'avancez pas, réalignez la sonde.";
    const lieu = Echo.ou(b, Echo.pointAiguille(b, n, n.len), etat);
    if (lieu && DANGER[lieu.t]) return `Pointe dans : ${lieu.n}. Reculez (↓) sans injecter.`;
    const c = Echo.couverture(b, etat.depots, etat), manque = c.filter(k => k.c < 0.6);
    if (st.vol && !manque.length) return 'Toutes les cibles sont imprégnées. Retirez l\'aiguille et terminez (Entrée).';
    const X = Echo.pointAiguille(b, n, n.len);
    const rest = b.aiguille.pointes.filter(([x, z]) => !etat.depots.some(d => d.v > 3 && Math.hypot(d.x - x, d.z - z) < 5));
    const [tx, tz] = (rest.length ? rest : b.aiguille.pointes).map(([x, z]) => [x, z + onde(x, 0)]).sort((a, c) => Math.hypot(a[0] - X[0], a[1] - X[2]) - Math.hypot(c[0] - X[0], c[1] - X[2]))[0], d = Math.hypot(tx - X[0], tz - X[2]);
    const plan = b.formes.find(s => s.plan && Math.abs(X[2] - s.surf(X[0], X[1])) < 1.5);
    if (d < 2.6 || plan) return st.depuisAsp > 4.5 ? 'Pointe en place. Aspirez (R) avant d\'injecter, puis tous les 5 mL.' : `Injectez en maintenant Espace et regardez la diffusion${manque.length && st.vol > 3 ? `. À couvrir : ${manque.map(k => k.n).join(', ')}` : ''}.`;
    const ideal = Math.atan2(tz, Echo.largeur(b) / 2 + 2 - n.cote * tx);
    if (!n.horsPlan && Math.abs(ideal - n.ang) > 0.06) return `Cible à ${fr(d)} mm. Rendez l'angle ${ideal > n.ang ? 'plus raide (→)' : 'moins raide (←)'} avant d'avancer.`;
    return `Avancez doucement (↑), pointe toujours visible. Cible à ${fr(d)} mm.`;
  }

  // --- boucle ---
  function boucle(t) {
    raf = requestAnimationFrame(boucle); const dt = Math.min(0.1, (t - der) / 1000); if (dt < 0.024) return; der = t; const s = t / 1000, p = etat.sonde, n = etat.aig, lent = actif.has('lent') ? 0.35 : 1;
    if (!fini) {
      const k = (a, c) => (actif.has(a) ? -1 : 0) + (actif.has(c) ? 1 : 0); p.rot = clamp(p.rot + k('rot-', 'rot+') * dt * 0.7 * lent, -1.6, 1.6); p.tilt = clamp(p.tilt + k('tilt-', 'tilt+') * dt * 0.35 * lent, -0.6, 0.6); etat.gain = clamp(etat.gain + k('gain-', 'gain+') * dt * 0.8, 0.4, 2.5);
      const dl = k('len-', 'len+'), da = k('ang-', 'ang+');
      if (n.dedans && (dl || da)) { const av = { len: n.len, ang: n.ang }; n.len = clamp(n.len + dl * dt * 13 * lent, 0, 110); n.ang = clamp(n.ang + da * dt * 0.45 * lent, 0.05, 1.45); controlePointe(av); }
      if (actif.has('inj')) injecte(dt * 2.5); else st.vide = false;
    }
    etat.pouls = pouls(s); etat.resp = Math.sin(s * 1.6); etat.teinte = st.leg;
    const im = Echo.rendre(b, etat), r = caler(cv, b, etat.prof, Math.max(300, innerHeight * 0.62)), A = afficher(cv, im, b, etat.prof), g = A.g;
    if (st.leg) { if (Echo.qualite(b, p) > 60 && !n.dedans) trajet(A, b, r); annoter(A, im, r); } cotes(A, b, p, r);
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = `500 ${10.5 * r}px Montserrat, system-ui, sans-serif`; g.textBaseline = 'middle'; const xr = Math.min(A.W - 26 * r, A.x0 + A.w - 24 * r);
    for (let z = 10; z < etat.prof; z += 10) { const y = A.px(0, z)[1]; g.fillRect(xr + 18 * r, y, 6 * r, 1.4 * r); g.fillText(z / 10, xr + 6 * r, y); } g.fillText('cm', xr + 2 * r, A.px(0, 5)[1]);
    if (!n.dedans && !n.horsPlan) { const [x, y] = A.px(n.cote * Echo.largeur(b) / 2, 0), c = n.cote; g.fillStyle = '#FFC83D'; g.beginPath(); const yy = y + 34 * r, xx = clamp(x, 0, A.W) - c * 5 * r; g.moveTo(xx, yy); g.lineTo(xx - c * 13 * r, yy + 9 * r); g.lineTo(xx, yy + 18 * r); g.fill(); }
    let aigSvg = ''; if (n.dedans) { const e = Echo.pointAiguille(b, n, -26), q = Echo.pointAiguille(b, n, 0), a = versCorps(b, e[0], e[1]), c = versCorps(b, q[0], q[1]); aigSvg = `<line class="aig" x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}"/>`; }
    $('.dyn', pad).innerHTML = dessinSonde(b, p) + aigSvg;
    const q = Echo.qualite(b, p), dose = st.vol * prod().c, max = prod().max * kg(), W = (e, x, c) => { e.style.width = clamp(x, 0, 100) + '%'; e.className = c || ''; };
    $('#q').textContent = q + ' %'; W($('#qb'), q); $('#v').textContent = fr(st.vol, 1) + ' mL'; W($('#vb'), st.vol / b.ml * 100); $('#do').textContent = `${fr(dose)} / ${fr(max)} mg`; W($('#db'), dose / max * 100, dose > max ? 'mal' : dose > 0.8 * max ? 'or' : '');
    const c = conseil(); if (c !== st.msg) { st.msg = c; $('#coach').textContent = c; }
    const tn = st.fixe ? 'Sonde fixée. Cliquez pour la libérer.' : 'La souris déplace la sonde ici. Cliquez pour la fixer, molette pour tourner.'; if ($('#tenue').textContent !== tn) $('#tenue').textContent = tn;
    const pu = [`Rotation ${Math.round(p.rot * DEG)}°`, `Bascule ${Math.round(p.tilt * DEG)}°`, n.dedans && `Aiguille ${Math.round(n.len)} mm, ${Math.round(n.ang * DEG)}°`, n.horsPlan && 'Hors plan', etat.doppler && 'Doppler', etat.pression && 'Compression'].filter(Boolean).join('  ·  '); if ($('#puces').textContent !== pu) $('#puces').textContent = pu;
    for (const [a, v] of [['press', !!etat.pression], ['dop', etat.doppler], ['leg', st.leg], ['fixe', st.fixe], ['aig', n.dedans]]) $(`[data-a=${a}]`).setAttribute('aria-pressed', v);
  }
  // --- entrées ---
  pad.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  const pos = e => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(pad.getScreenCTM().inverse()); return depuisCorps(b, q.x, q.y); };
  const bouger = e => { dernierSouris = pos(e); if (st.fixe || fini) return; const d = decal || [0, 0]; etat.sonde.x = clamp(dernierSouris[0] + d[0], -60, 60); etat.sonde.y = clamp(dernierSouris[1] + d[1], -60, 60); };
  let bas = null;
  pad.onpointermove = e => { if (e.pointerType === 'mouse' || bas) bouger(e); };
  pad.onpointerenter = () => { if (!st.fixe && !etat.aig.dedans) decal = null; };
  pad.onpointerdown = e => { document.activeElement?.blur?.(); bas = [e.clientX, e.clientY]; if (e.pointerType !== 'mouse') { pad.setPointerCapture(e.pointerId); const m = pos(e); decal = [etat.sonde.x - m[0], etat.sonde.y - m[1]]; dernierSouris = m; } };
  pad.onpointerup = e => { if (bas && Math.hypot(e.clientX - bas[0], e.clientY - bas[1]) < 6) { bouger(e); action('fixe'); } bas = null; };
  pad.onpointercancel = () => { bas = null; };
  pad.addEventListener('wheel', e => { e.preventDefault(); if (!fini) etat.sonde.rot = clamp(etat.sonde.rot + Math.sign(e.deltaY) * 0.05, -1.6, 1.6); }, { passive: false });
  const kd = e => {
    if (dlg.open || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const k = e.key.toLowerCase(); if (k === 'shift') return actif.add('lent');
    const a = CLES[k]; if (!a || (/^(A|BUTTON)$/.test(e.target.tagName) && (k === 'enter' || k === ' '))) return; e.preventDefault(); if (CONTINU.has(a)) actif.add(a); else if (!e.repeat) action(a);
  };
  const ku = e => { const k = e.key.toLowerCase(); actif.delete(k === 'shift' ? 'lent' : CLES[k]); }, flou = () => actif.clear();
  document.querySelectorAll('[data-a]').forEach(x => {
    const a = x.dataset.a; if (CONTINU.has(a)) { x.onpointerdown = e => { e.preventDefault(); x.setPointerCapture(e.pointerId); actif.add(a); }; x.onpointerup = x.onpointercancel = () => actif.delete(a); x.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); actif.add(a); } }; x.onkeyup = x.onblur = () => actif.delete(a); x.oncontextmenu = e => e.preventDefault(); }
    else x.onclick = e => { action(a); if (e.detail) x.blur(); };
  });
  // un bouton cliqué ou une liste modifiée ne doit pas garder le clavier (Espace injecte)
  $('.sim').addEventListener('click', e => { if (e.detail) e.target.closest('button')?.blur(); });
  $('.sim').addEventListener('change', e => e.target.blur());
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', flou);
  init(); raf = requestAnimationFrame(boucle);
  arret = () => { cancelAnimationFrame(raf); removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', flou); };
  window.__sim = { get etat() { return etat; }, get st() { return st; } };   // pour les essais automatiques
}

// ---------- Navigation ----------
function route() {
  arret(); arret = () => {}; const m = location.hash.slice(1).match(/^(fiche|simulateur)-(.+)$/), b = m && BLOCS.find(b => b.id === m[2]);
  if (!b) accueil(); else (m[1] === 'fiche' ? fiche : simulateur)(b); scrollTo(0, 0);
}
addEventListener('hashchange', route); route();
}
