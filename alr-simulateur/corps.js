/* Vues du corps (400 x 400, 1,6 px par mm). Patient côté droit, sauf le dos (gauche). */
const PX_MM = 1.6;
const lig = d => `<path class="relief" d="${d}"/>`, osl = d => `<path class="osl" d="${d}"/>`, txt = (x, y, t, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}">${t}</text>`;
const peau = d => `<path class="peau" d="${d}"/>`;
const CORPS = {
  cou: peau('M150 -5C160 60 152 112 118 150C88 178 40 190 14 226C2 246 -5 280 -5 300V405H405V-5Z')
    + lig('M405 62C350 92 290 84 236 44C214 28 200 12 196 -5') + lig('M212 34C232 100 262 170 292 222') + lig('M252 62C268 120 288 180 304 218') + lig('M30 300C52 330 66 366 70 405')
    + osl('M292 232C250 214 196 238 150 236C112 234 80 218 48 224') + lig('M300 236C306 242 316 242 322 236') + `<circle class="osp" cx="52" cy="262" r="6"/>`
    + txt(118, 224, 'Clavicule') + txt(300, 150, 'SCM', 'start') + txt(26, 284, 'Coracoïde', 'start') + txt(330, 262, 'Sternum'),
  aisselle: peau('M-5 128C80 118 170 104 260 92C310 84 360 60 405 50V405H300C296 350 288 318 262 300C190 306 90 296 -5 280Z')
    + lig('M-5 170C70 158 150 160 226 176') + lig('M262 300C254 272 258 236 282 204') + lig('M300 330C318 280 330 240 330 200') + `<path class="pouls" d="M20 212C100 206 190 208 290 196"/>`
    + txt(90, 150, 'Biceps') + txt(90, 266, 'Triceps') + txt(330, 180, 'Aisselle') + txt(60, 226, 'Pouls axillaire'),
  abdomen: peau('M52 -5C60 60 44 130 48 200C50 250 34 300 30 405H405V-5Z')
    + osl('M232 40C190 60 140 120 66 142') + osl('M42 282C62 262 88 262 104 284') + lig('M232 60V200') + lig('M160 70C146 140 150 220 178 300') + `<ellipse class="osp" cx="232" cy="216" rx="7" ry="9"/>`
    + txt(120, 84, 'Rebord costal') + txt(70, 306, 'Crête iliaque', 'start') + txt(248, 220, 'Ombilic', 'start') + txt(240, 100, 'Ligne médiane', 'start'),
  hanche: peau('M70 -5C66 60 58 110 52 170C44 250 52 330 60 405H288C296 350 306 310 330 280C340 310 344 360 346 405H405V-5Z')
    + osl('M110 128C150 160 230 210 300 234') + `<circle class="osp" cx="110" cy="128" r="8"/><circle class="osp" cx="302" cy="235" r="6"/><path class="pouls" d="M214 176C226 200 234 250 240 330"/>`
    + txt(98, 108, 'EIAS') + txt(314, 240, 'Pubis', 'start') + txt(236, 178, 'Ligament inguinal', 'start') + txt(224, 316, 'Pouls fémoral', 'end'),
  cuisse: peau('M70 -5C76 90 100 210 124 300C130 330 132 370 134 405H284C286 360 292 330 304 296C328 210 342 90 346 -5Z')
    + lig('M100 -5C140 90 240 200 292 320') + lig('M130 -5C176 90 262 190 302 290') + `<ellipse class="relief" cx="206" cy="362" rx="34" ry="30"/>`
    + txt(206, 366, 'Rotule') + txt(150, 200, 'Quadriceps') + txt(264, 120, 'Sartorius', 'start'),
  genou: peau('M96 -5C100 90 116 200 124 290C120 330 108 360 104 405H318C316 360 302 330 296 290C304 200 322 90 326 -5Z')
    + lig('M136 292C158 230 184 160 204 96') + lig('M286 292C262 230 236 160 212 96') + osl('M124 296C170 310 250 310 296 296')
    + txt(208, 326, 'Pli poplité') + txt(120, 190, 'Semi-membraneux', 'start') + txt(304, 190, 'Biceps', 'end'),
  dos: peau('M-5 40C60 30 120 24 170 -5H258C308 24 370 30 405 40V405H-5Z')
    + osl('M52 110C90 100 120 104 134 112C130 160 116 210 96 246C74 200 58 150 52 110Z') + osl('M376 110C338 100 308 104 294 112C298 160 312 210 332 246C354 200 370 150 376 110Z')
    + [...Array(13)].map((_, i) => `<circle class="osp" cx="214" cy="${34 + i * 29}" r="4.5"/>`).join('') + txt(88, 138, 'Scapula') + txt(226, 40, 'Épineuses', 'start'),
};
// monde (mm) <-> dessin du corps
function versCorps(b, x, y) { const a = b.pos[2] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [b.pos[0] + PX_MM * (x * c - y * s), b.pos[1] + PX_MM * (x * s + y * c)]; }
function depuisCorps(b, X, Y) { const a = b.pos[2] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = (X - b.pos[0]) / PX_MM, dy = (Y - b.pos[1]) / PX_MM; return [dx * c + dy * s, -dx * s + dy * c]; }
function dessinSonde(b, p) {
  const [X, Y] = versCorps(b, p.x, p.y), l = Math.min(80, Echo.largeur(b) * PX_MM);
  return `<g transform="translate(${X.toFixed(1)} ${Y.toFixed(1)}) rotate(${(b.pos[2] + p.rot * 57.296).toFixed(1)})"><rect class="ombre" x="${-l / 2}" y="-6" width="${l}" height="18" rx="8"/><rect class="sonde" x="${-l / 2}" y="${(-8 - p.tilt * 20).toFixed(1)}" width="${l}" height="16" rx="7"/><circle class="repere" cx="${-l / 2 + 7}" cy="${(-p.tilt * 20).toFixed(1)}" r="3.4"/></g>`;
}
function svgCorps(b, dedans, id = '') {
  return `<svg class="corps" ${id && `id="${id}"`} viewBox="0 0 400 400" role="img" aria-label="Zone de ponction : ${b.nom}"><defs><radialGradient id="gp${id}" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#e9b48f"/><stop offset="1" stop-color="#b97d5b"/></radialGradient></defs><g style="--peau:url(#gp${id})">${CORPS[b.region]}</g><g class="dyn">${dedans || ''}</g></svg>`;
}
