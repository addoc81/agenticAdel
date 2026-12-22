/* Moteur d'échographie simulée.
   Repère du patient (mm) : x = le long de la sonde (gauche -> droite de l'écran),
   y = balayage perpendiculaire à la sonde, z = profondeur.
   Chaque image est une vraie coupe : pour chaque ligne de tir on calcule où elle
   traverse l'anatomie 3D du bloc, puis on ajoute speckle, ombres et renforcements.
   Aucun accès au DOM ici : le moteur se teste avec Node (voir test.js). */
const Echo = (() => {
  const NR = 240, NS = 400, FLUIDE = 250;
  const R_CONVEXE = 60, DEMI_ANGLE = Math.PI / 6;
  const NERFS = { nerf: 1, racine: 1 }, VAISSEAUX = { artere: 1, veine: 1 };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---- Textures de bruit périodiques 512 x 512 ----
  let graine = 12345;
  const rnd = () => (graine = (graine * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  function flou(src, rx, ry) {
    const t = new Float32Array(512 * 512), o = new Float32Array(512 * 512);
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      let s = 0; for (let k = -rx; k <= rx; k++) s += src[j * 512 + ((i + k) & 511)]; t[j * 512 + i] = s;
    }
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      let s = 0; for (let k = -ry; k <= ry; k++) s += t[((j + k) & 511) * 512 + i]; o[j * 512 + i] = s;
    }
    return o;
  }
  const blanc = () => { const a = new Float32Array(512 * 512); for (let i = 0; i < a.length; i++) a[i] = rnd() + rnd() + rnd() - 1.5; return a; };
  function normalise(a) {
    let m = 0, v = 0; for (const x of a) m += x; m /= a.length;
    for (const x of a) v += (x - m) ** 2; v = Math.sqrt(v / a.length);
    for (let i = 0; i < a.length; i++) a[i] = (a[i] - m) / v; return a;
  }
  const re = normalise(flou(blanc(), 1, 1)), im = normalise(flou(blanc(), 1, 1));
  const SPK = new Float32Array(512 * 512);
  for (let i = 0; i < SPK.length; i++) SPK[i] = Math.hypot(re[i], im[i]) * 0.8;
  const FIB = normalise(flou(flou(blanc(), 9, 1), 5, 1));   // fibres musculaires, septa
  const NUA = normalise(flou(flou(blanc(), 12, 12), 8, 8)); // variations lentes

  // ---- Géométrie ----
  const largeur = b => b.convexe ? 2 * R_CONVEXE * Math.sin(DEMI_ANGLE) : 40;
  // point du plan de coupe (u latéral, v hors plan, z) -> repère patient
  function versPatient(p, u, v, z) {
    const c = Math.cos(p.rot), s = Math.sin(p.rot), w = v + z * Math.tan(p.tilt);
    return [p.x + u * c - w * s, p.y + u * s + w * c, z];
  }
  function versSonde(p, X) {
    const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = X[0] - p.x, dy = X[1] - p.y;
    return [dx * c + dy * s, -dx * s + dy * c - X[2] * Math.tan(p.tilt), X[2]];
  }
  // paramètres d'une ellipse à la position y, avec pouls et compression veineuse
  function ellipse(sh, y, etat) {
    const e = sh.f(y); if (!e || !(e[2] > 0.05)) return null;
    let [cx, cz, rx, rz, rot = 0, bend = 0] = e;
    if (sh.t === 'artere') { const k = 1 + 0.07 * (etat.pouls || 0); rx *= k; rz *= k; }
    if (sh.t === 'veine') { rz *= 1 - 0.93 * (etat.pression || 0); rx *= 1 + 0.15 * (etat.pression || 0); }
    return [cx, cz, rx, rz, rot, bend];
  }
  function rho2(e, x, z) {
    let dx = x - e[0], dz = z - e[1] - e[5] * dx * dx;
    if (e[4]) { const c = Math.cos(e[4]), s = Math.sin(e[4]); [dx, dz] = [dx * c + dz * s, -dx * s + dz * c]; }
    return (dx / e[2]) ** 2 + (dz / e[3]) ** 2;
  }

  // Dans quelle structure se trouve un point ?
  const PRIO = { os: 5, plevre: 4, perit: 4, artere: 3, veine: 3, nerf: 2, racine: 2, tendon: 1, muscle: 0 };
  function ou(b, X, etat) {
    let best = null, bp = -1; const [x, y, z] = X;
    for (const sh of b.formes) {
      const p = PRIO[sh.t]; if (p === undefined || p < bp) continue;
      let dedans = false;
      if (sh.f) { const e = ellipse(sh, y, etat); dedans = !!e && rho2(e, x, z) < 1; }
      else if (sh.top) { dedans = z > sh.top(x, y) && z < sh.bot(x, y); }
      else dedans = z > sh.surf(x, y);
      if (dedans) { best = sh; bp = p; }
    }
    return best;
  }
  const forme = (b, id) => b.formes.find(s => s.id === id);

  // ---- Dépôts d'anesthésique ----
  const epaisseur = v => 1 + 0.8 * Math.sqrt(v);
  const rayonPlan = v => Math.sqrt(2 * v * 1000 / (Math.PI * epaisseur(v)));
  const rayonLibre = v => Math.cbrt(v * 1000 / 9.2);
  const cote = (b, x, y, z) => { const s = b.barriere && forme(b, b.barriere).surf(x, y); return s === s && s !== undefined ? z > s : null; };
  function injecter(b, depots, X, ml, etat) {
    const [x, y, z] = X; let plan = null;
    for (const sh of b.formes) if (sh.plan && Math.abs(z - sh.surf(x, y)) < 1.5) plan = sh.id;
    const lieu = ou(b, X, etat), dans = lieu ? lieu.t : null;
    if (VAISSEAUX[dans]) return { lieu, plan: null };
    const d = depots.find(d => d.plan === plan && Math.hypot(d.x - x, (d.y - y), d.z - z) < 5 && (plan || d.muscle === (dans === 'muscle' ? lieu.id : null)));
    if (d) d.v += ml;
    else depots.push({ x, y, z, v: ml, plan, muscle: !plan && dans === 'muscle' ? lieu.id : null, cote: cote(b, x, y, z) });
    return { lieu, plan };
  }
  function dansDepot(b, d, x, y, z, etat) {
    if (d.plan) return false;
    const a = rayonLibre(d.v), q = ((x - d.x) / (1.25 * a)) ** 2 + ((z - d.z) / (0.8 * a)) ** 2 + ((y - d.y) / (2.2 * a)) ** 2;
    if (q > 1) return false;
    if (d.cote !== null) { const c = cote(b, x, y, z); if (c !== null && c !== d.cote) return false; }
    if (d.muscle) { const l = ou(b, [x, y, z], etat); return !!l && l.id === d.muscle; }
    return true;
  }
  // couverture (0 à 1) de chaque cible
  function couverture(b, depots, etat) {
    return b.cibles.map(c => {
      const sh = forme(b, c.id);
      if (sh.plan) {
        const v = depots.filter(d => d.plan === c.id && (!c.zone || c.zone(d.x, d.y))).reduce((s, d) => s + d.v, 0);
        return { id: c.id, n: sh.n, c: clamp(v / c.ml, 0, 1) };
      }
      let best = 0;
      for (const d0 of depots) {
        const e = ellipse(sh, d0.y, etat); if (!e) continue; let k = 0;
        for (let i = 0; i < 24; i++) {
          const t = i / 24 * 2 * Math.PI, x = e[0] + Math.cos(t) * (e[2] + 0.5), z = e[1] + Math.sin(t) * (e[3] + 0.5);
          if (depots.some(d => dansDepot(b, d, x, d0.y, z, etat))) k++;
        }
        best = Math.max(best, k / 24);
      }
      return { id: c.id, n: sh.n, c: best };
    });
  }

  // ---- Rendu ----
  const amp = new Float32Array(NS), amp2 = new Float32Array(NS), ids = new Uint8Array(NS), ids2 = new Uint8Array(NS), vit = new Float32Array(NS), vit2 = new Float32Array(NS);
  const aig = new Float32Array(NR * NS);
  const rgba = new Uint8ClampedArray(NR * NS * 4), carte = new Uint8Array(NR * NS);

  function peindreAiguille(b, etat, prof) {
    aig.fill(0); const n = etat.aig; if (!n || !n.dedans || n.len <= 0) return;
    const ds = prof / NS, W = largeur(b), pas = 0.15;
    const refl = n.horsPlan ? 1 : 0.18 + 0.95 * Math.pow(Math.cos(n.ang), 1.3);
    for (let d = 0; d <= n.len; d += pas) {
      const [u, v, z] = versSonde(etat.sonde, pointAiguille(b, n, d)), g = Math.exp(-((v / 1.1) ** 2)); if (g < 0.03) continue;
      let i, s;
      if (b.convexe) { const th = Math.atan2(u, z + R_CONVEXE); i = (th / DEMI_ANGLE + 1) / 2 * (NR - 1); s = (Math.hypot(u, z + R_CONVEXE) - R_CONVEXE) / ds; }
      else { i = (u / W + 0.5) * (NR - 1); s = z / ds; }
      const pointe = d > n.len - 1.2, f = g * refl * (pointe ? 1.7 : 1);
      for (let k = 0; k < 4; k++) {           // l'aiguille puis ses réverbérations
        const sk = Math.round(s + k * 1.3 / ds), a = f * [1, 0.32, 0.18, 0.09][k], h = k ? 1 : Math.max(2, 0.45 / ds);
        for (let j = -h; j <= h; j++) for (let q = -1; q <= 1; q++) {
          const ii = Math.round(i) + q, ss = Math.round(sk + j); if (ii < 0 || ii >= NR || ss < 0 || ss >= NS) continue;
          const val = a * (1 - Math.abs(j) / (h + 1)) * (q ? 0.7 : 1), p = ii * NS + ss; if (val > aig[p]) aig[p] = val;
        }
      }
    }
  }
  function pointAiguille(b, n, d) {
    const p = n.pose;
    if (n.horsPlan) return versPatient(p, 0, -12 + d * Math.cos(n.ang), d * Math.sin(n.ang));
    return versPatient(p, n.cote * (largeur(b) / 2 + 2 - d * Math.cos(n.ang)), 0, d * Math.sin(n.ang));
  }

  /* etat : { sonde:{x,y,rot,tilt}, prof, gain, pouls, resp, pression, doppler, depots, aig, teinte } */
  function rendre(b, etat) {
    const p = etat.sonde, prof = etat.prof, ds = prof / NS, W = largeur(b), press = etat.pression || 0;
    const c = Math.cos(p.rot), sn = Math.sin(p.rot), tt = Math.tan(p.tilt), gain = etat.gain || 1, t = etat.t || 0, resp = etat.resp || 0;
    const K = 1 + 0.12 * press, F = b.formes, stats = F.map(() => [0, 0, 0]), reserve = F.map(() => [0, 0, 0]);
    peindreAiguille(b, etat, prof);
    const pu = p.x * c + p.y * sn, pv = -p.x * sn + p.y * c;
    for (let i = 0; i < NR; i++) {
      let u0, du, z0, dz;
      if (b.convexe) { const th = (i / (NR - 1) * 2 - 1) * DEMI_ANGLE; du = Math.sin(th); dz = Math.cos(th); u0 = R_CONVEXE * du; z0 = R_CONVEXE * dz - R_CONVEXE; }
      else { u0 = (i / (NR - 1) - 0.5) * W; du = 0; z0 = 0; dz = 1; }
      dz *= K;
      const xz = z => p.x + (u0 + du * (z - z0) / dz) * c - z * tt * sn, yz = z => p.y + (u0 + du * (z - z0) / dz) * sn + z * tt * c;
      const sde = z => (z - z0) / dz / ds;
      // fond : peau, graisse sous-cutanée, tissu conjonctif
      const ug = u0 + pu;
      for (let s = 0; s < NS; s++) {
        const z = z0 + s * ds * dz, U = ug + du * s * ds;
        const f = FIB[((z * 5 + 900) & 511) * 512 + ((U * 1.6 + 2000) & 511)];
        const g = b.graisse + NUA[(((U * 3) + 3000) & 511)] * 0.5;
        amp[s] = s * ds < 1.3 ? 0.75 : z < g ? 0.2 + (f > 1 ? 0.3 : f > 0.4 ? 0.1 : 0) : 0.25 + f * 0.03;
        ids[s] = 0; vit[s] = 0;
      }
      // structures, dans l'ordre de la description du bloc
      for (let k = 0; k < F.length; k++) {
        const sh = F[k], ty = sh.t;
        if (sh.f) {
          let e = ellipse(sh, yz(12), etat); if (e) e = ellipse(sh, yz(e[1]), etat); if (!e) continue;
          const zx = (e[4] ? Math.max(e[2], e[3]) : e[3]) + Math.abs(e[5]) * e[2] * e[2] + 0.5;
          const xc = xz(e[1]); if (Math.abs(xc - e[0]) > Math.max(e[2], e[3]) + 2 + zx * Math.abs(du / dz) + zx * Math.abs(tt * sn)) continue;
          const s0 = Math.max(0, sde(e[1] - zx) | 0), s1 = Math.min(NS - 1, sde(e[1] + zx) | 0), rm = Math.min(e[2], e[3]);
          const an = ty === 'nerf' || ty === 'tendon' ? Math.exp(-(((p.tilt - (sh.tilt || 0)) / 0.2) ** 2)) : 1;
          for (let s = s0; s <= s1; s++) {
            const z = z0 + s * ds * dz, x = xz(z), r2 = rho2(e, x, z) * (ty === 'muscle' ? 1 + 0.05 * NUA[((z * 6 + 800 + k * 60) & 511) * 512 + ((x * 6 + 3000) & 511)] : 1); if (r2 >= 1) continue;
            const r = Math.sqrt(r2), bord = (1 - r) * rm, haut = Math.abs(z - e[1]) / e[3];
            let a;
            if (ty === 'muscle') {
              const f = FIB[((z * 4.5 + 700 + k * 77) & 511) * 512 + (((ug + du * s * ds) * 3 + 2500) & 511)];
              a = 0.13 + (f > 1.1 ? 0.3 : f > 0.6 ? 0.08 : 0); if (bord < 0.45) a = 0.25 + 0.5 * haut;
            } else if (ty === 'nerf') {       // nid d'abeille hyperéchogène
              const pasN = 0.95, qx = x / pasN, qz = z / (pasN * 0.87), l = Math.floor(qz), hx = qx + (l & 1 ? 0.5 : 0);
              const m = Math.hypot(hx - Math.floor(hx) - 0.5, (qz - l - 0.5) * 0.87);
              a = (bord < 0.35 ? 0.85 : m < 0.33 ? 0.16 : 0.72); a = 0.17 + (a - 0.17) * an;
            } else if (ty === 'racine') a = bord < 0.4 ? 0.62 : 0.07;
            else if (ty === 'tendon') a = 0.12 + 0.7 * an;
            else if (ty === 'os') { a = z < e[1] && (1 - r) * e[3] < 0.9 ? 0.35 + 1.5 * haut : 0.02; }
            else { a = bord < 0.3 ? 0.45 : 0.015; vit[s] = bord < 0.15 ? 0 : 1 - r2 * 0.8; }
            if (!VAISSEAUX[ty]) vit[s] = 0;
            amp[s] = a; ids[s] = k + 1;
          }
        } else if (sh.top) {
          let zt = b.graisse; for (let q = 0; q < 3; q++) zt = sh.top(xz(zt), yz(zt));
          let zb = zt + 3; for (let q = 0; q < 3; q++) zb = sh.bot(xz(zb), yz(zb));
          if (!(zb - zt > 0.4)) continue;
          const s0 = Math.max(0, sde(zt) | 0), s1 = Math.min(NS - 1, sde(zb) | 0);
          for (let s = s0; s <= s1; s++) {
            const z = z0 + s * ds * dz, bord = Math.min(z - zt, zb - z);
            const f = FIB[((z * 4.5 + 700 + k * 77) & 511) * 512 + (((ug + du * s * ds) * 2 + 2500) & 511)];
            amp[s] = bord < 0.4 ? 0.7 : 0.13 + (f > 1.1 ? 0.3 : f > 0.6 ? 0.08 : 0); ids[s] = k + 1; vit[s] = 0;
          }
        } else {
          let z1 = 20; for (let q = 0; q < 4; q++) z1 = sh.surf(xz(z1), yz(z1)); if (!(z1 === z1)) continue;
          const s0 = Math.round(sde(z1)); if (s0 >= NS || s0 < 0) continue;
          if (ty === 'fascia') { const h = Math.max(1, Math.round((sh.e || 0.4) / ds)); for (let s = s0; s < Math.min(NS, s0 + h); s++) if (!NERFS[F[ids[s] - 1]?.t] && !VAISSEAUX[F[ids[s] - 1]?.t]) { amp[s] = Math.max(amp[s], 0.8); ids[s] = k + 1; } continue; }
          const xx = xz(z1), yy = yz(z1), pente = (sh.surf(xx + 0.7 * c, yy + 0.7 * sn) - sh.surf(xx - 0.7 * c, yy - 0.7 * sn)) / 1.4 || 0, inc = Math.exp(-((pente / 0.9) ** 2));
          for (let s = s0; s < NS; s++) {
            const d = (s - s0) * ds; ids[s] = k + 1; vit[s] = 0;
            if (ty === 'os') amp[s] = d < 0.9 ? 0.3 + 1.6 * inc : 0.02;
            else {                              // plèvre / péritoine : ligne brillante puis artefacts
              const al = ty === 'plevre' ? Math.exp(-((((d + z1 / 2) % z1) - z1 / 2) ** 2) / 0.4) * (d > z1 / 2 ? 0.25 : 0) : 0;
              const bouge = NUA[((d * 6 + 100) & 511) * 512 + (((ug * 5 + resp * 60) | 0) + 5000 & 511)];
              amp[s] = d < 0.7 ? 1.5 : (0.17 + bouge * 0.05) * Math.exp(-d / 22) + al;
            }
          }
        }
      }
      // anesthésique local : autour des nerfs, ou en lentille dans un plan (hydrodissection)
      for (const d of etat.depots || []) {
        if (d.plan) {
          const sh = forme(b, d.plan); let z1 = d.z; for (let q = 0; q < 3; q++) z1 = sh.surf(xz(z1), yz(z1));
          if (!(z1 === z1)) continue;
          const R = rayonPlan(d.v), r = Math.hypot(xz(z1) - d.x, yz(z1) - d.y); if (r > R) continue;
          const h = epaisseur(d.v) * (1 - (r / R) ** 2), sp = sde(z1 + 0.3), hs = h / ds, D = 25 / ds;
          for (let s = 0; s < NS; s++) {
            if (s < sp) { amp2[s] = amp[s]; ids2[s] = ids[s]; vit2[s] = vit[s]; }
            else if (s < sp + hs) { amp2[s] = 0.02; ids2[s] = FLUIDE; vit2[s] = 0; }
            else { const q = Math.round(s - hs * Math.exp(-(s - sp - hs) / D)); amp2[s] = amp[q]; ids2[s] = ids[q]; vit2[s] = vit[q]; }
          }
          amp.set(amp2); ids.set(ids2); vit.set(vit2);
        } else {
          const a = rayonLibre(d.v), zR = 0.85 * a, s0 = Math.max(0, sde(d.z - zR) | 0), s1 = Math.min(NS - 1, sde(d.z + zR) | 0);
          for (let s = s0; s <= s1; s++) {
            const sh = F[ids[s] - 1]; if (sh && (PRIO[sh.t] >= 1 || (sh.t === 'muscle' && !d.muscle))) continue;
            const z = z0 + s * ds * dz, w = 1 + 0.07 * NUA[((z * 9 + 400) & 511) * 512 + ((ug * 9 + 3000) & 511)];
            if (dansDepot(b, d, d.x + (xz(z) - d.x) * w, yz(z), d.z + (z - d.z) * w, etat)) { amp[s] = 0.03; ids[s] = FLUIDE; }
          }
        }
      }
      // formation de l'image le long de la ligne de tir
      let cum = 1;
      for (let s = 0; s < NS; s++) {
        const id = ids[s], sh = id && id !== FLUIDE ? F[id - 1] : null, ty = sh ? sh.t : '', j = (s * NR + i) * 4, z = s * ds;
        const U = ug + du * z, V = (pv + (z0 + z * dz) * tt) / 1.3, sl = Math.floor(V), w = V - sl;
        const X = (U * 5.5 + 6000) | 0, Y = (z * 9 + 3000) | 0;
        const n1 = SPK[((Y + sl * 97) & 511) * 512 + ((X + sl * 211) & 511)], n2 = SPK[((Y + (sl + 1) * 97) & 511) * 512 + ((X + (sl + 1) * 211) & 511)];
        const spk = n1 * (1 - w) + n2 * w;
        let I = amp[s] * cum * (0.25 + 0.75 * spk) + 0.006 * (1 + z / 20) * spk;
        const ai = aig[i * NS + s]; if (ai) I = Math.max(I, ai * (0.75 + 0.25 * spk) * Math.max(0.4, cum));
        if (ty === 'os') { if (amp[s] > 0.1) cum *= Math.pow(0.03, ds / 0.9); else cum = Math.min(cum, 0.05); }
        else if (id === FLUIDE || VAISSEAUX[ty]) cum = Math.min(1.7, cum * (1 + 0.05 * ds));
        else cum *= 1 - 0.0025 * ds;
        let v = 255 * Math.pow(clamp(I * gain, 0, 1), 0.62), r = v, g = v, bl = v;
        if (etat.doppler && vit[s] > 0) {
          const sens = Math.sin(p.tilt) + 0.09, a = ty === 'artere' ? 0.3 + 0.7 * (etat.pouls || 0) : 0.4 + 0.15 * resp, q = clamp(vit[s] * a * (0.45 + 5 * Math.abs(sens)) * (0.7 + 0.3 * spk), 0, 1);
          if (q > 0.12) { if ((ty === 'artere') === (sens > 0)) { r = 140 + 115 * q; g = 210 * q * q; bl = 20; } else { r = 20; g = 170 * q * q; bl = 140 + 115 * q; } }
        }
        if (sh && cum > 0.2) { const st = ty === 'plevre' && i > NR * 0.3 ? reserve[id - 1] : stats[id - 1]; if (ty === 'plevre' && amp[s] < 1.4) { /* on ne compte que la ligne pleurale */ } else st[0] += i; st[1] += s; st[2]++; }
        if (etat.teinte) {
          const q = id === FLUIDE ? [60, 220, 210, 0.35] : TEINTES[ty];
          if (q && (cum > 0.15 || ty === 'os')) { r += (q[0] - r) * q[3]; g += (q[1] - g) * q[3]; bl += (q[2] - bl) * q[3]; }
        }
        rgba[j] = r; rgba[j + 1] = g; rgba[j + 2] = bl; rgba[j + 3] = 255; carte[s * NR + i] = id;
      }
    }
    stats.forEach((s, k) => { if (s[2] < 14 && reserve[k][2]) stats[k] = reserve[k]; });
    return { rgba, NR, NS, carte, stats: stats.map((s, k) => ({ sh: F[k], n: s[2], i: s[0] / s[2], s: s[1] / s[2] })) };
  }
  const TEINTES = { nerf: [255, 200, 61, 0.42], racine: [255, 200, 61, 0.45], artere: [239, 60, 60, 0.45], veine: [70, 130, 255, 0.45], muscle: [205, 95, 85, 0.13], tendon: [240, 240, 220, 0.25] };

  // Qualité de la coupe (0 à 100)
  function qualite(b, p) {
    const g = (d, tol, s) => Math.exp(-((Math.max(0, Math.abs(d) - tol) / s) ** 2));
    const o = b.opt || {}, tol = b.tol || [4, 9];
    return Math.round(100 * g(p.x - (o.x || 0), tol[0], 9) * g(p.y - (o.y || 0), tol[1], 11) * g(p.rot, 0.17, 0.4) * g(p.tilt - (o.tilt || 0), 0.08, 0.2));
  }
  return { NR, NS, FLUIDE, R_CONVEXE, DEMI_ANGLE, NERFS, VAISSEAUX, largeur, versPatient, versSonde, pointAiguille, ou, forme, injecter, couverture, rendre, qualite, clamp, ellipse };
})();
if (typeof module !== 'undefined') module.exports = Echo;
