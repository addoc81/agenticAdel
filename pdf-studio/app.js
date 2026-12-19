// Folio : éditeur PDF dans le navigateur.
// Affichage : pdf.js. Écriture du PDF : pdf-lib. Tout se passe sur l'appareil.
import * as pdfjs from './vendor/pdf.min.js';

const { PDFDocument, StandardFonts, rgb, degrees, BlendMode, pushGraphicsState, popGraphicsState,
  setTextRenderingMode, TextRenderingMode, setCharacterSqueeze,
  PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown, PDFOptionList } = window.PDFLib;

const V = (p) => new URL(p, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = V('./vendor/pdf.worker.min.js');

/* ---------- petits utilitaires ---------- */
const $ = (id) => document.getElementById(id);
const PATHS = {
  select: 'M5 3l6.5 17 2.4-7.1L21 10.5z',
  edit: 'M4 7V4h12v3M10 4v15M7.5 19h5M14.5 20.5l6-6 2 2-6 6h-2z',
  text: 'M4 7V4h16v3M12 4v16M8 20h8',
  note: 'M4 4h16v11l-5 5H4zM15 20v-5h5',
  hl: 'M9 11l-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4',
  ink: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  rect: 'M4 5h16v14H4z',
  wo: 'M20 20H8l-5-5L13 5l8 8-7 7M7 11l7 7',
  sig: 'M3 16c3-6 5-8 6-6s-3 7 0 7 4-5 6-5-1 4 1 4 3-2 5-2M3 21h18',
  img: 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 8h.01',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
  minus: 'M5 12h14', plus: 'M12 5v14M5 12h14',
  up: 'M18 15l-6-6-6 6', down: 'M6 9l6 6 6-6',
  rotL: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5', rotR: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  pages: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
};
const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let toastT;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
}
const hex2rgb = (h) => { const n = parseInt(h.slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
const toHex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

/* Polices : affichage (Google Fonts compatibles) et équivalent PDF standard.
   K = distance haut de boîte -> ligne de base, pour line-height 1.2. */
const FONTS = {
  helv: { label: 'Sans (Helvetica)', css: "Arimo, Arial, 'Liberation Sans', sans-serif", K: 0.9465, std: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'] },
  times: { label: 'Serif (Times)', css: "Tinos, 'Times New Roman', 'Liberation Serif', serif", K: 0.9375, std: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'] },
  courier: { label: 'Mono (Courier)', css: "Cousine, 'Courier New', monospace", K: 0.8665, std: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'] },
};
const COLORS = ['#1a1a1a', '#d32f2f', '#1565c0', '#2e7d32', '#ffd400', '#ff8fa3', '#ffffff'];

/* ---------- état ---------- */
const S = {
  docs: new Map(),     // id -> { name, bytes, pdf }
  pages: [],           // { id, doc, index, w, h, irot, rot }
  objs: {},            // pageId -> [objets]
  imgs: {},            // clé -> dataURL (images et signatures)
  zoom: 1, tool: 'select', sel: null, cur: null, name: 'document',
  def: { color: '#1a1a1a', hl: '#ffd400', font: 'helv', fs: 12, bold: false, italic: false, sw: 2 },
};
const C = new Map();     // pageId -> cache d'affichage
const pageCache = new Map(); // "doc:index" -> promesse PDFPageProxy
const H = { u: [], r: [], last: null };
let dirty = false;
// Pont vers le logiciel de bureau (Electron) : absent dans un navigateur.
const desk = window.folio || null;
function setDirty(v) { if (v !== dirty) { dirty = v; desk?.setDirty(v); } }

const sc = () => S.zoom * 4 / 3; // pixels écran par point PDF

/* ---------- barre d'outils ---------- */
const TOOLS = [
  ['select', 'Sélection : déplacer, redimensionner, remplir les formulaires (V)'],
  ['edit', 'Modifier le texte existant du PDF (E)'],
  ['text', 'Ajouter du texte (T)'],
  ['note', 'Ajouter une note (N)'],
  '-',
  ['hl', 'Surligner une zone (H)'],
  ['ink', 'Dessin à main levée (D)'],
  ['rect', 'Rectangle (R)'],
  ['wo', 'Masquer / effacer une zone (B)'],
  '-',
  ['sig', 'Signer'],
  ['img', 'Insérer une image'],
];
$('tools').innerHTML = TOOLS.map((t) => t === '-' ? '<hr>' :
  `<button data-tool="${t[0]}" title="${t[1]}" aria-label="${t[1]}" aria-pressed="false">${ico(t[0])}</button>`).join('') +
  `<hr class="sideT"><button class="sideT" id="bSide" title="Pages" aria-label="Afficher les pages">${ico('pages')}</button>`;
$('bUndo').innerHTML = ico('undo'); $('bRedo').innerHTML = ico('redo');
$('bZout').innerHTML = ico('minus'); $('bZin').innerHTML = ico('plus');
$('qPrev').innerHTML = ico('up'); $('qNext').innerHTML = ico('down');

function setTool(t) {
  if (t === 'sig') { openSignature(); return; }
  if (t === 'img') { $('fImg').click(); return; }
  S.tool = t;
  document.querySelectorAll('#tools [data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === t));
  const v = $('view');
  v.classList.toggle('t-select', t === 'select');
  v.classList.toggle('t-edit', t === 'edit');
  v.classList.toggle('mk', ['text', 'note', 'hl', 'ink', 'rect', 'wo'].includes(t));
  if (t !== 'select' && t !== 'edit') select(null);
  if (t === 'edit') { visiblePages().forEach(drawHits); toast('Cliquez sur une ligne du PDF pour la corriger'); }
  renderProps();
}
$('tools').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'bSide') { document.body.classList.toggle('sideOn'); return; }
  setTool(b.dataset.tool);
});

/* ---------- chargement ---------- */
async function loadDoc(bytes, name) {
  const id = uid();
  const task = pdfjs.getDocument({
    data: bytes.slice(), standardFontDataUrl: V('./vendor/standard_fonts/'), wasmUrl: V('./vendor/wasm/'),
    iccUrl: V('./vendor/iccs/'), isEvalSupported: false, enableXfa: false,
  });
  task.onPassword = (cb, reason) => askPassword(reason === 2).then((pw) => pw == null ? task.destroy() : cb(pw));
  const pdf = await task.promise;
  S.docs.set(id, { name, bytes, pdf });
  const pages = [];
  for (let i = 0; i < pdf.numPages; i++) {
    const pg = await getPage(id, i);
    const vp = pg.getViewport({ scale: 1 });
    pages.push({ id: uid(), doc: id, index: i, w: vp.width, h: vp.height, irot: pg.rotate, rot: 0 });
  }
  return pages;
}
function getPage(doc, i) {
  const k = doc + ':' + i;
  if (!pageCache.has(k)) pageCache.set(k, S.docs.get(doc).pdf.getPage(i + 1));
  return pageCache.get(k);
}
async function readFile(f) { return new Uint8Array(await f.arrayBuffer()); }

async function openFiles(files, append) {
  files = [...files].filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
  if (!files.length) { toast('Choisissez un fichier PDF'); return; }
  const items = [];
  for (const f of files) items.push({ name: f.name, bytes: await readFile(f) });
  return openItems(items, append);
}
// items : [{ name, bytes }] (fichiers choisis, déposés, ou reçus du logiciel de bureau)
async function openItems(files, append) {
  toast('Ouverture…', 10000);
  try {
    let added = [];
    for (const f of files) added = added.concat(await loadDoc(f.bytes, f.name));
    if (!append || !S.pages.length) {
      select(null); SR.hits = []; SR.q = ''; $('q').value = '';
      S.pages = added; S.objs = {}; S.name = files[0].name.replace(/\.pdf$/i, '');
      H.u = []; H.r = []; H.last = snap(); setDirty(false);
      S.zoom = fitZoom();
    } else {
      S.pages = S.pages.concat(added); commit();
    }
    rebuild();
    toast(append ? `${added.length} page(s) ajoutée(s)` : `${files[0].name} ouvert`);
    if (append) scrollToPage(added[0].id);
  } catch (err) {
    console.error(err);
    toast(err?.name === 'PasswordException' ? 'Mot de passe requis' : 'Impossible de lire ce PDF');
  }
}
$('bOpen').onclick = () => $('fOpen').click();
$('bAdd').onclick = () => $('fAdd').click();
$('fOpen').onchange = (e) => { openFiles(e.target.files, false); e.target.value = ''; };
$('fAdd').onchange = (e) => { openFiles(e.target.files, true); e.target.value = ''; };

let dragN = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { dragN++; $('drop').hidden = false; } });
addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('drop').hidden = true; } });
addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault(); dragN = 0; $('drop').hidden = true;
  openFiles(e.dataTransfer.files, S.pages.length > 0 && e.shiftKey);
});

/* ---------- historique ---------- */
const snap = () => JSON.stringify({ pages: S.pages, objs: S.objs });
function commit() {
  const now = snap(); if (now === H.last) return;
  H.u.push(H.last); if (H.u.length > 150) H.u.shift();
  H.r = []; H.last = now; setDirty(true); updUndo();
}
function restore(str) {
  const prev = S.pages.map((p) => p.id + p.rot).join();
  const d = JSON.parse(str); S.pages = d.pages; S.objs = d.objs; H.last = str; select(null);
  if (S.pages.map((p) => p.id + p.rot).join() !== prev) rebuild(); else S.pages.forEach((p) => drawObjs(p.id));
  updUndo(); setDirty(true);
}
function undo() { if (!H.u.length) return; H.r.push(H.last); restore(H.u.pop()); }
function redo() { if (!H.r.length) return; H.u.push(H.last); restore(H.r.pop()); }
function updUndo() { $('bUndo').disabled = !H.u.length; $('bRedo').disabled = !H.r.length; }
$('bUndo').onclick = undo; $('bRedo').onclick = redo;

/* ---------- affichage des pages ---------- */
const io = new IntersectionObserver((ents) => {
  for (const e of ents) {
    const c = C.get(e.target.dataset.id); if (!c) continue;
    c.vis = e.isIntersecting;
    if (c.vis) renderPage(e.target.dataset.id);
  }
}, { root: $('view'), rootMargin: '800px 0px' });

function rebuild() {
  const host = $('pages');
  const keep = new Set(S.pages.map((p) => p.id));
  for (const [id, c] of C) if (!keep.has(id)) { io.unobserve(c.el); c.el.remove(); C.delete(id); }
  for (const p of S.pages) {
    let c = C.get(p.id);
    if (!c) {
      const el = document.createElement('div');
      el.className = 'pg'; el.dataset.id = p.id;
      el.innerHTML = '<div class="sheet"><canvas></canvas><div class="annotationLayer"></div><div class="srl"></div><div class="txl"></div><div class="ovl"></div></div>';
      c = { el, sheet: el.firstChild, canvas: el.querySelector('canvas'), ann: el.querySelector('.annotationLayer'),
        srl: el.querySelector('.srl'), txl: el.querySelector('.txl'), ovl: el.querySelector('.ovl'), z: 0, vis: false };
      C.set(p.id, c); io.observe(el);
    }
    host.appendChild(c.el);
    sizePage(p);
    drawObjs(p.id);
  }
  $('empty').hidden = S.pages.length > 0;
  if (!S.pages.some((p) => p.id === S.cur)) S.cur = S.pages[0]?.id || null;
  buildThumbs(); applyZoomLabel(); drawSearch(); updInfo();
}
function sizePage(p) {
  const c = C.get(p.id), s = sc(), r = p.rot % 360, side = r % 180 !== 0;
  c.el.style.width = (side ? p.h : p.w) * s + 'px';
  c.el.style.height = (side ? p.w : p.h) * s + 'px';
  c.sheet.style.width = p.w * s + 'px';
  c.sheet.style.height = p.h * s + 'px';
  c.sheet.style.transform = `translate(-50%,-50%) rotate(${r}deg)`;
  c.sheet.style.setProperty('--s', s);
  c.sheet.style.setProperty('--total-scale-factor', s);
}
async function renderPage(id) {
  const p = S.pages.find((x) => x.id === id), c = C.get(id);
  if (!p || !c || c.z === S.zoom) return;
  const z = S.zoom; c.z = z;
  let dpr = Math.min(devicePixelRatio || 1, 2);
  const s = sc();
  while (p.w * s * dpr * p.h * s * dpr > 14e6 && dpr > 0.5) dpr /= 1.25;
  if (!p.doc) {
    c.canvas.width = Math.floor(p.w * s * dpr); c.canvas.height = Math.floor(p.h * s * dpr);
    const g = c.canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.canvas.width, c.canvas.height);
    if (S.tool === 'edit') drawHits(id);
    return;
  }
  const pg = await getPage(p.doc, p.index);
  const vp = pg.getViewport({ scale: s * dpr });
  // rendu dans un canvas temporaire pour éviter un flash blanc pendant le zoom
  const tmp = document.createElement('canvas');
  tmp.width = Math.floor(vp.width); tmp.height = Math.floor(vp.height);
  try {
    c.task?.cancel();
    c.task = pg.render({ canvas: tmp, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS,
      annotationStorage: S.docs.get(p.doc).pdf.annotationStorage });
    await c.task.promise;
  } catch (e) { if (e?.name !== 'RenderingCancelledException') console.error(e); if (c.z === z) c.z = 0; return; }
  if (c.z !== z) return;
  c.canvas.width = tmp.width; c.canvas.height = tmp.height;
  c.canvas.getContext('2d').drawImage(tmp, 0, 0);
  if (!c.annDone) { c.annDone = true; renderForms(p, pg, c).catch((e) => console.warn('formulaires', e)); }
  if (S.tool === 'edit') drawHits(id);
}
const linkService = {
  eventBus: { on() {}, off() {}, _on() {}, _off() {}, dispatch() {} },
  addLinkAttributes(a, url) { a.href = url; a.target = '_blank'; a.rel = 'noopener'; },
  getDestinationHash: () => '#', getAnchorUrl: () => '#', goToDestination() {}, executeNamedAction() {},
  executeSetOCGState() {}, getAttachmentContent() {},
};
async function renderForms(p, pg, c) {
  const annots = await pg.getAnnotations({ intent: 'display' });
  if (!annots.some((a) => a.annotationType === 20)) return; // 20 = widget (champ de formulaire)
  const vp = pg.getViewport({ scale: 1 }).clone({ dontFlip: true });
  const layer = new pdfjs.AnnotationLayer({ div: c.ann, page: pg, viewport: vp, linkService,
    annotationStorage: S.docs.get(p.doc).pdf.annotationStorage });
  await layer.render({ annotations: annots, renderForms: true, linkService, enableScripting: false });
  c.ann.addEventListener('input', () => setDirty(true));
}
function visiblePages() { return S.pages.filter((p) => C.get(p.id)?.vis).map((p) => p.id); }

/* ---------- zoom ---------- */
function fitZoom() {
  const maxW = Math.max(...S.pages.map((p) => (p.rot % 180 ? p.h : p.w)), 300);
  const avail = $('view').clientWidth - 64; // marge + place de la barre de défilement
  return clamp(avail / (maxW * 4 / 3), 0.3, 1.25);
}
let zT;
function setZoom(z, anchor) {
  const v = $('view');
  const fy = v.scrollTop / Math.max(1, v.scrollHeight);
  S.zoom = clamp(Math.round(z * 100) / 100, 0.25, 5);
  S.pages.forEach(sizePage);
  v.scrollTop = fy * v.scrollHeight;
  applyZoomLabel();
  clearTimeout(zT);
  zT = setTimeout(() => { for (const [id, c] of C) if (c.vis) renderPage(id); }, 160);
}
function applyZoomLabel() { $('bZval').textContent = Math.round(S.zoom * 100) + ' %'; }
$('bZin').onclick = () => setZoom(S.zoom * 1.2);
$('bZout').onclick = () => setZoom(S.zoom / 1.2);
$('bZval').onclick = () => setZoom(fitZoom());
$('view').addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault(); setZoom(S.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
}, { passive: false });

/* ---------- page courante ---------- */
function updInfo() {
  const i = S.pages.findIndex((p) => p.id === S.cur);
  $('pgInfo').textContent = S.pages.length ? `Page ${i + 1} / ${S.pages.length}` : '';
  document.querySelectorAll('#thumbs li').forEach((li) => li.classList.toggle('cur', li.dataset.id === S.cur));
}
let scT;
$('view').addEventListener('scroll', () => {
  clearTimeout(scT);
  scT = setTimeout(() => {
    const v = $('view').getBoundingClientRect(), mid = v.top + v.height / 3;
    let best = null, bd = 1e9;
    for (const p of S.pages) {
      const r = C.get(p.id).el.getBoundingClientRect();
      const d = mid < r.top ? r.top - mid : mid > r.bottom ? mid - r.bottom : 0;
      if (d < bd) { bd = d; best = p.id; }
    }
    if (best && best !== S.cur) {
      S.cur = best; updInfo();
      document.querySelector(`#thumbs li[data-id="${best}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  }, 80);
});
function scrollToPage(id) { const c = C.get(id); if (c) { $('view').scrollTo({ top: c.el.offsetTop - 16 }); S.cur = id; updInfo(); } }

/* ---------- miniatures et organisation ---------- */
const tio = new IntersectionObserver((ents) => {
  for (const e of ents) if (e.isIntersecting) { tio.unobserve(e.target); renderThumb(e.target.closest('li').dataset.id); }
}, { root: $('thumbs'), rootMargin: '300px 0px' });

function buildThumbs() {
  const ol = $('thumbs');
  ol.innerHTML = S.pages.map((p, i) => {
    const side = p.rot % 180 !== 0, w = side ? p.h : p.w, h = side ? p.w : p.h, k = 120 / Math.max(w, h);
    return `<li data-id="${p.id}" draggable="true" class="${p.id === S.cur ? 'cur' : ''}">
      <div class="tc" style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"><canvas></canvas></div>
      <div class="tb"><span>${i + 1}</span>
        <button data-a="rotL" title="Pivoter à gauche" aria-label="Pivoter la page ${i + 1} à gauche">${ico('rotL')}</button>
        <button data-a="rotR" title="Pivoter à droite" aria-label="Pivoter la page ${i + 1} à droite">${ico('rotR')}</button>
        <button data-a="up" title="Monter" aria-label="Monter la page ${i + 1}">${ico('up')}</button>
        <button data-a="down" title="Descendre" aria-label="Descendre la page ${i + 1}">${ico('down')}</button>
        <button data-a="del" title="Supprimer la page" aria-label="Supprimer la page ${i + 1}">${ico('trash')}</button>
      </div></li>`;
  }).join('');
  ol.querySelectorAll('canvas').forEach((cv) => tio.observe(cv));
}
async function renderThumb(id) {
  const p = S.pages.find((x) => x.id === id); if (!p) return;
  const cv = document.querySelector(`#thumbs li[data-id="${id}"] canvas`); if (!cv) return;
  const box = cv.parentElement, dpr = Math.min(devicePixelRatio || 1, 2);
  cv.style.width = box.style.width; cv.style.height = box.style.height;
  cv.width = parseFloat(box.style.width) * dpr; cv.height = parseFloat(box.style.height) * dpr;
  if (!p.doc) { const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); return; }
  const pg = await getPage(p.doc, p.index);
  const rot = (p.irot + p.rot) % 360;
  const vp = pg.getViewport({ scale: 1, rotation: rot });
  const vp2 = pg.getViewport({ scale: cv.width / vp.width, rotation: rot });
  try { await pg.render({ canvas: cv, viewport: vp2 }).promise; } catch { /* ignoré */ }
}
$('thumbs').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li) return;
  const b = e.target.closest('button'), id = li.dataset.id, i = S.pages.findIndex((p) => p.id === id);
  if (!b) { scrollToPage(id); document.body.classList.remove('sideOn'); return; }
  const p = S.pages[i];
  if (b.dataset.a === 'rotL') p.rot = (p.rot + 270) % 360;
  if (b.dataset.a === 'rotR') p.rot = (p.rot + 90) % 360;
  if (b.dataset.a === 'up' && i > 0) S.pages.splice(i - 1, 0, S.pages.splice(i, 1)[0]);
  if (b.dataset.a === 'down' && i < S.pages.length - 1) S.pages.splice(i + 1, 0, S.pages.splice(i, 1)[0]);
  if (b.dataset.a === 'del') {
    if (S.pages.length === 1) { toast('Un PDF doit garder au moins une page'); return; }
    S.pages.splice(i, 1); toast('Page supprimée (Ctrl+Z pour annuler)');
  }
  commit(); rebuild();
});
let dragId = null;
$('thumbs').addEventListener('dragstart', (e) => { dragId = e.target.closest('li')?.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); });
$('thumbs').addEventListener('dragover', (e) => {
  if (!dragId) return; e.preventDefault();
  document.querySelectorAll('#thumbs li.over').forEach((x) => x.classList.remove('over'));
  e.target.closest('li')?.classList.add('over');
});
$('thumbs').addEventListener('drop', (e) => {
  if (!dragId) return; e.preventDefault(); e.stopPropagation();
  const to = e.target.closest('li')?.dataset.id;
  const from = S.pages.findIndex((p) => p.id === dragId);
  if (to && to !== dragId) {
    const [m] = S.pages.splice(from, 1);
    S.pages.splice(S.pages.findIndex((p) => p.id === to) + (from <= S.pages.findIndex((p) => p.id === to) ? 1 : 0), 0, m);
    commit(); rebuild();
  }
  dragId = null;
});
$('thumbs').addEventListener('dragend', () => { dragId = null; document.querySelectorAll('#thumbs li.over').forEach((x) => x.classList.remove('over')); });
$('bBlank').onclick = () => {
  if (!S.pages.length) return;
  const i = Math.max(0, S.pages.findIndex((p) => p.id === S.cur));
  const ref = S.pages[i];
  const np = { id: uid(), doc: null, index: 0, w: ref.w, h: ref.h, irot: 0, rot: 0 };
  S.pages.splice(i + 1, 0, np); commit(); rebuild(); scrollToPage(np.id);
};

/* ---------- coordonnées ---------- */
// Coordonnées "base" = points PDF, origine en haut à gauche de la page telle qu'affichée sans rotation ajoutée.
function toBase(id, e) {
  const p = S.pages.find((x) => x.id === id), r = C.get(id).el.getBoundingClientRect(), s = sc();
  const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const a = -p.rot * Math.PI / 180, ux = dx * Math.cos(a) - dy * Math.sin(a), uy = dx * Math.sin(a) + dy * Math.cos(a);
  return { x: (ux + p.w * s / 2) / s, y: (uy + p.h * s / 2) / s };
}
const U = (v) => `calc(var(--s) * ${+v.toFixed(2)}px)`;

/* ---------- texte du PDF (lignes) ---------- */
async function getLines(p) {
  const c = C.get(p.id);
  if (c.lines) return c.lines;
  if (!p.doc) return (c.lines = []);
  const pg = await getPage(p.doc, p.index);
  const vp = pg.getViewport({ scale: 1 });
  const tc = await pg.getTextContent();
  const raw = [];
  for (const it of tc.items) {
    if (!it.str) continue;
    const tx = pdfjs.Util.transform(vp.transform, it.transform);
    const fs = Math.hypot(tx[2], tx[3]);
    if (fs < 1 || Math.abs(Math.atan2(tx[1], tx[0])) > 0.02) continue;
    const st = tc.styles[it.fontName] || {};
    const asc = st.ascent || 0.8, desc = st.descent || -0.2;
    raw.push({ x: tx[4], base: tx[5], w: it.width * vp.scale, fs, asc, desc, str: it.str, fontName: it.fontName, family: st.fontFamily });
  }
  raw.sort((a, b) => Math.abs(a.base - b.base) < a.fs * 0.3 ? a.x - b.x : a.base - b.base);
  const lines = [];
  for (const it of raw) {
    const L = lines[lines.length - 1];
    const gap = L ? it.x - (L.x + L.w) : 0;
    if (L && Math.abs(L.base - it.base) < L.fs * 0.3 && Math.abs(L.fs - it.fs) < L.fs * 0.2 && gap > -L.fs * 0.5 && gap < L.fs * 0.9) {
      if (gap > L.fs * 0.12 && !/\s$/.test(L.str) && !/^\s/.test(it.str)) L.str += ' ';
      L.str += it.str; L.w = it.x + it.w - L.x;
    } else if (it.str.trim()) {
      lines.push({ ...it });
    }
  }
  for (const L of lines) {
    L.str = L.str.replace(/\s+$/, '');
    L.top = L.base - L.asc * L.fs; L.h = (L.asc - L.desc) * L.fs;
    let f = null; try { if (pg.commonObjs.has(L.fontName)) f = pg.commonObjs.get(L.fontName); } catch { /* police non chargée */ }
    const nm = (f?.name || f?.loadedName || '') + ' ' + (f?.fallbackName || '');
    L.bold = !!f?.bold || /bold|black|heavy|semibold|demi/i.test(nm);
    L.italic = !!f?.italic || /italic|oblique/i.test(nm);
    L.font = /courier|mono/i.test(nm) || L.family === 'monospace' ? 'courier'
      : /times|roman|serif|georgia|garamond|cambria|minion|book/i.test(nm.replace(/sans[- ]?serif|sans/ig, '')) || L.family === 'serif' ? 'times' : 'helv';
  }
  return (c.lines = lines);
}
function coveredBy(p, L) {
  const cx = L.x + Math.min(L.w, 6), cy = L.top + L.h / 2;
  return (S.objs[p.id] || []).some((o) => o.cover && cx >= o.cover.x && cx <= o.cover.x + o.cover.w && cy >= o.cover.y && cy <= o.cover.y + o.cover.h);
}
async function drawHits(id) {
  const p = S.pages.find((x) => x.id === id); if (!p) return;
  const c = C.get(id), lines = await getLines(p);
  c.txl.innerHTML = lines.map((L, i) => coveredBy(p, L) ? '' :
    `<div data-l="${i}" title="Cliquer pour modifier" style="left:${L.x / p.w * 100}%;top:${L.top / p.h * 100}%;width:${L.w / p.w * 100}%;height:${L.h / p.h * 100}%"></div>`).join('');
}
// Couleurs du texte et du fond, lues sur le rendu de la page.
function sampleColors(p, box) {
  const cv = C.get(p.id).canvas, k = cv.width / p.w;
  const x0 = clamp(Math.floor((box.x - 2) * k), 0, cv.width - 1), y0 = clamp(Math.floor((box.y - 2) * k), 0, cv.height - 1);
  const x1 = clamp(Math.ceil((box.x + box.w + 2) * k), x0 + 1, cv.width), y1 = clamp(Math.ceil((box.y + box.h + 2) * k), y0 + 1, cv.height);
  let d;
  try { d = cv.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, x1 - x0, y1 - y0); } catch { return { fg: '#000000', bg: '#ffffff' }; }
  const W = d.width, Hh = d.height, px = d.data, cnt = new Map();
  const at = (x, y) => { const j = (y * W + x) * 4; return [px[j], px[j + 1], px[j + 2]]; };
  for (let x = 0; x < W; x++) for (const y of [0, Hh - 1]) { const c = at(x, y); const q = c.map((v) => v >> 4).join(); cnt.set(q, (cnt.get(q) || 0) + 1); }
  for (let y = 0; y < Hh; y++) for (const x of [0, W - 1]) { const c = at(x, y); const q = c.map((v) => v >> 4).join(); cnt.set(q, (cnt.get(q) || 0) + 1); }
  const top = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map((v) => v * 16 + 8);
  const bg = top.map((v) => (v > 240 ? 255 : v));
  let best = null, bd = 0;
  for (let y = 1; y < Hh - 1; y += 1) for (let x = 1; x < W - 1; x += 1) {
    const c = at(x, y), dd = Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]);
    if (dd > bd) { bd = dd; best = c; }
  }
  return { bg: toHex(...bg), fg: bd > 60 ? toHex(...best) : '#000000' };
}
$('pages').addEventListener('click', async (e) => {
  const hit = e.target.closest('.txl div'); if (!hit || S.tool !== 'edit') return;
  const id = hit.closest('.pg').dataset.id, p = S.pages.find((x) => x.id === id);
  const L = (await getLines(p))[+hit.dataset.l];
  const cover = { x: L.x - 1, y: L.top - 1, w: L.w + 2, h: L.h + 2 };
  const col = sampleColors(p, cover);
  cover.c = col.bg;
  const o = { id: uid(), type: 'text', x: L.x, y: L.base - FONTS[L.font].K * L.fs, fs: +L.fs.toFixed(2), font: L.font,
    bold: L.bold, italic: L.italic, color: col.fg, text: L.str, cover };
  (S.objs[id] ||= []).push(o);
  drawObjs(id); drawHits(id); select(o.id); startEdit(o.id, false);
});

/* ---------- objets (annotations ajoutées) ---------- */
function findObj(oid) {
  for (const pid in S.objs) { const o = S.objs[pid].find((x) => x.id === oid); if (o) return { o, pid }; }
  return null;
}
function objHTML(o, p) {
  const sel = o.id === S.sel ? ' sel' : '';
  if (o.type === 'text') {
    const f = FONTS[o.font];
    const cov = o.cover ? `<div class="cover" style="left:${U(o.cover.x)};top:${U(o.cover.y)};width:${U(o.cover.w)};height:${U(o.cover.h)};background:${o.cover.c}"></div>` : '';
    return cov + `<div class="o t${o.bg ? ' note' : ''}${sel}" data-oid="${o.id}" style="left:${U(o.x - (o.bg ? 4 : 0))};top:${U(o.y - (o.bg ? 4 : 0))};font-size:${U(o.fs)};font-family:${f.css};color:${o.color};font-weight:${o.bold ? 700 : 400};font-style:${o.italic ? 'italic' : 'normal'};${o.bg ? `background:${o.bg};padding:${U(4)}` : ''}">${esc(o.text)}</div>`;
  }
  if (o.type === 'hl' || o.type === 'rect' || o.type === 'wo') {
    const st = o.type === 'rect' ? `border:${U(o.sw)} solid ${o.color}` : `background:${o.color}`;
    return `<div class="o ${o.type}${sel}" data-oid="${o.id}" style="left:${U(o.x)};top:${U(o.y)};width:${U(o.w)};height:${U(o.h)};${st}"></div>`;
  }
  if (o.type === 'ink') {
    const d = o.pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('');
    return `<svg class="o ink${sel}" data-oid="${o.id}" viewBox="0 0 ${p.w} ${p.h}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="${o.color}" stroke-width="${o.sw}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  if (o.type === 'img') return `<img class="o img${sel}" data-oid="${o.id}" alt="" draggable="false" src="${S.imgs[o.key]}" style="left:${U(o.x)};top:${U(o.y)};width:${U(o.w)};height:${U(o.h)}">`;
  return '';
}
function handleFor(o) {
  if (o.type === 'ink') return '';
  let x, y;
  if (o.type === 'text') { const el = document.querySelector(`[data-oid="${o.id}"]`); if (!el) return ''; x = o.x - (o.bg ? 4 : 0) + el.offsetWidth / sc(); y = o.y - (o.bg ? 4 : 0) + el.offsetHeight / sc(); }
  else { x = o.x + o.w; y = o.y + o.h; }
  return `<div class="hd" data-h="${o.id}" style="left:${U(x)};top:${U(y)}"></div>`;
}
function drawObjs(pid) {
  const c = C.get(pid), p = S.pages.find((x) => x.id === pid); if (!c || !p) return;
  if (c.ovl.querySelector('[contenteditable]')) return;
  const list = S.objs[pid] || [];
  c.ovl.innerHTML = list.map((o) => objHTML(o, p)).join('');
  const so = list.find((o) => o.id === S.sel);
  if (so) c.ovl.insertAdjacentHTML('beforeend', handleFor(so));
}
function select(oid) {
  const prev = S.sel ? findObj(S.sel) : null;
  S.sel = oid;
  if (prev) drawObjs(prev.pid);
  const now = oid ? findObj(oid) : null;
  if (now && now.pid !== prev?.pid) drawObjs(now.pid);
  renderProps();
}
function delSel() {
  const f = S.sel && findObj(S.sel); if (!f) return;
  S.objs[f.pid] = S.objs[f.pid].filter((o) => o.id !== S.sel);
  S.sel = null; drawObjs(f.pid); if (S.tool === 'edit') drawHits(f.pid); renderProps(); commit();
}

/* édition en place d'un texte */
function startEdit(oid, selectAll = true) {
  const f = findObj(oid); if (!f) return;
  const el = C.get(f.pid).ovl.querySelector(`[data-oid="${oid}"]`); if (!el) return;
  C.get(f.pid).ovl.querySelector('.hd')?.remove();
  try { el.contentEditable = 'plaintext-only'; } catch { el.contentEditable = 'true'; }
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.spellcheck = true; el.focus();
  const r = document.createRange(); r.selectNodeContents(el); if (!selectAll) r.collapse(false);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  const done = () => {
    el.removeEventListener('blur', done);
    el.removeAttribute('contenteditable');
    const t = el.innerText.replace(/\n$/, '');
    if (!t.trim() && !f.o.cover) { S.objs[f.pid] = S.objs[f.pid].filter((o) => o.id !== oid); S.sel = null; }
    else f.o.text = t;
    drawObjs(f.pid); if (S.tool === 'edit') drawHits(f.pid); renderProps(); commit();
  };
  el.addEventListener('blur', done);
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); el.blur(); } e.stopPropagation(); });
}

/* ---------- interactions souris / tactile ---------- */
let drag = null;
$('pages').addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  const pgEl = e.target.closest('.pg'); if (!pgEl) return;
  const pid = pgEl.dataset.id, pt = toBase(pid, e);
  if (e.target.closest('[contenteditable]')) return;
  const hd = e.target.closest('.hd');
  if (hd) {
    const f = findObj(hd.dataset.h); if (!f) return;
    e.preventDefault(); e.stopPropagation();
    const el = C.get(pid).ovl.querySelector(`[data-oid="${f.o.id}"]`);
    drag = { kind: 'resize', pid, o: f.o, p0: pt, o0: { ...f.o }, h0: el ? el.offsetHeight / sc() : 1 };
    pgEl.setPointerCapture(e.pointerId); return;
  }
  const oEl = e.target.closest('.o');
  if (oEl && (S.tool === 'select' || S.tool === 'edit')) {
    const f = findObj(oEl.dataset.oid); if (!f) return;
    e.preventDefault();
    if (S.sel !== f.o.id) select(f.o.id);
    drag = { kind: 'move', pid, o: f.o, p0: pt, o0: JSON.parse(JSON.stringify(f.o)), moved: false };
    pgEl.setPointerCapture(e.pointerId); return;
  }
  if (S.tool === 'select') { if (!e.target.closest('.annotationLayer section')) select(null); return; }
  const t = S.tool, d = S.def;
  if (t === 'text' || t === 'note') {
    e.preventDefault();
    const o = { id: uid(), type: 'text', x: pt.x, y: pt.y - d.fs * 0.6, fs: d.fs, font: d.font, bold: d.bold, italic: d.italic,
      color: t === 'note' ? '#1a1a1a' : d.color, text: t === 'note' ? 'Note' : 'Votre texte', bg: t === 'note' ? '#fff3a3' : null };
    (S.objs[pid] ||= []).push(o); drawObjs(pid);
    setTool('select'); select(o.id);
    setTimeout(() => startEdit(o.id, true), 0);
    return;
  }
  if (['hl', 'rect', 'wo', 'ink'].includes(t)) {
    e.preventDefault();
    const c = C.get(pid);
    if (t === 'ink') {
      const o = { id: uid(), type: 'ink', pts: [[pt.x, pt.y]], color: d.color, sw: d.sw };
      (S.objs[pid] ||= []).push(o);
      drag = { kind: 'ink', pid, o };
    } else {
      const dr = document.createElement('div'); dr.className = 'draft'; c.ovl.appendChild(dr);
      drag = { kind: 'box', pid, t, p0: pt, dr };
    }
    pgEl.setPointerCapture(e.pointerId);
  }
});
$('pages').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const pt = toBase(drag.pid, e), p = S.pages.find((x) => x.id === drag.pid);
  if (drag.kind === 'move') {
    const dx = pt.x - drag.p0.x, dy = pt.y - drag.p0.y;
    if (Math.abs(dx) + Math.abs(dy) > 0.5) drag.moved = true;
    const o = drag.o, o0 = drag.o0;
    if (o.type === 'ink') o.pts = o0.pts.map((q) => [q[0] + dx, q[1] + dy]);
    else { o.x = o0.x + dx; o.y = o0.y + dy; }
    if (o.cover) o.cover = o0.cover; // le masque reste sur le texte d'origine
    drawObjs(drag.pid);
  } else if (drag.kind === 'resize') {
    const o = drag.o, o0 = drag.o0;
    if (o.type === 'text') {
      const nh = Math.max(4, pt.y - (o0.y - (o0.bg ? 4 : 0)));
      o.fs = clamp(+(o0.fs * nh / drag.h0).toFixed(1), 4, 300);
    } else if (o.type === 'img') {
      const w = Math.max(10, pt.x - o0.x); o.w = w; o.h = w * o0.h / o0.w;
    } else { o.w = Math.max(4, pt.x - o0.x); o.h = Math.max(4, pt.y - o0.y); }
    drawObjs(drag.pid); renderProps();
  } else if (drag.kind === 'ink') {
    const last = drag.o.pts[drag.o.pts.length - 1];
    if (Math.hypot(pt.x - last[0], pt.y - last[1]) > 0.8) { drag.o.pts.push([+pt.x.toFixed(2), +pt.y.toFixed(2)]); drawObjs(drag.pid); }
  } else if (drag.kind === 'box') {
    const x = clamp(Math.min(pt.x, drag.p0.x), 0, p.w), y = clamp(Math.min(pt.y, drag.p0.y), 0, p.h);
    const w = Math.abs(pt.x - drag.p0.x), h = Math.abs(pt.y - drag.p0.y);
    Object.assign(drag.dr.style, { left: U(x), top: U(y), width: U(w), height: U(h) });
    drag.box = { x, y, w, h };
  }
});
function endDrag() {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.kind === 'box') {
    d.dr.remove();
    const b = d.box;
    if (b && b.w > 3 && b.h > 3) {
      const o = { id: uid(), type: d.t, ...b, color: d.t === 'hl' ? S.def.hl : d.t === 'wo' ? '#ffffff' : S.def.color, sw: S.def.sw };
      (S.objs[d.pid] ||= []).push(o); drawObjs(d.pid); commit();
    }
    return;
  }
  if (d.kind === 'ink') { if (d.o.pts.length < 2) d.o.pts.push([d.o.pts[0][0] + 0.5, d.o.pts[0][1] + 0.5]); drawObjs(d.pid); commit(); return; }
  if (d.kind === 'move' && !d.moved) return;
  drawObjs(d.pid); commit();
}
$('pages').addEventListener('pointerup', endDrag);
$('pages').addEventListener('pointercancel', endDrag);
$('pages').addEventListener('dblclick', (e) => {
  const el = e.target.closest('.o.t'); if (el) startEdit(el.dataset.oid, false);
});

/* ---------- barre de propriétés ---------- */
function renderProps() {
  const bar = $('props');
  const f = S.sel ? findObj(S.sel) : null;
  const o = f?.o;
  const tool = S.tool;
  const showText = o ? o.type === 'text' : ['text', 'note'].includes(tool);
  const showStroke = o ? ['ink', 'rect'].includes(o.type) : ['ink', 'rect'].includes(tool);
  const hasColor = o ? o.type !== 'img' : ['text', 'hl', 'ink', 'rect'].includes(tool);
  if (!o && !['text', 'note', 'hl', 'ink', 'rect', 'wo', 'edit'].includes(tool)) { bar.hidden = true; return; }
  if (tool === 'edit' && !o) { bar.hidden = false; bar.innerHTML = '<span class="lab">Cliquez sur une ligne pour la réécrire. Videz-la pour effacer ce texte.</span>'; return; }
  if (tool === 'wo' && !o) { bar.hidden = false; bar.innerHTML = '<span class="lab">Tracez un rectangle pour masquer une zone (fond blanc). À l’enregistrement, Folio propose de l’effacer définitivement du fichier.</span>'; return; }
  const cur = o ? (o.type === 'text' && o.bg ? o.bg : o.color) : tool === 'hl' ? S.def.hl : S.def.color;
  let h = '';
  if (hasColor) {
    h += COLORS.map((c) => `<button class="sw" data-c="${c}" style="background:${c}" aria-label="Couleur ${c}" aria-pressed="${cur?.toLowerCase() === c}"></button>`).join('');
    h += `<input type="color" id="pc" value="${/^#[0-9a-f]{6}$/i.test(cur || '') ? cur : '#000000'}" aria-label="Autre couleur"><span class="sep"></span>`;
  }
  if (showText) {
    const t = o || S.def;
    h += `<select id="pf" aria-label="Police">${Object.entries(FONTS).map(([k, v]) => `<option value="${k}"${t.font === k ? ' selected' : ''}>${v.label}</option>`).join('')}</select>
      <input type="number" id="ps" min="4" max="300" step="0.5" value="${t.fs}" aria-label="Taille du texte">
      <button id="pb" aria-pressed="${!!t.bold}" title="Gras"><b>G</b></button>
      <button id="pi" aria-pressed="${!!t.italic}" title="Italique"><i>I</i></button>`;
    if (o) h += `<button id="pe">Modifier</button>`;
  }
  if (showStroke) h += `<span class="lab">Épaisseur</span><input type="number" id="pw" min="0.5" max="30" step="0.5" value="${o ? o.sw : S.def.sw}" aria-label="Épaisseur">`;
  if (o?.cover) h += `<button id="pr" title="Rétablir le texte d'origine">Texte d'origine</button>`;
  if (o) h += `<span class="sep"></span><button id="pdel" title="Supprimer (Suppr)">${ico('trash')}</button>`;
  bar.innerHTML = h; bar.hidden = !h;
}
$('props').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const f = S.sel && findObj(S.sel), o = f?.o;
  if (b.dataset.c) {
    const c = b.dataset.c;
    if (o) { if (o.type === 'text' && o.bg) o.bg = c; else o.color = c; }
    else if (S.tool === 'hl') S.def.hl = c; else S.def.color = c;
  } else if (b.id === 'pb') { if (o) o.bold = !o.bold; else S.def.bold = !S.def.bold; }
  else if (b.id === 'pi') { if (o) o.italic = !o.italic; else S.def.italic = !S.def.italic; }
  else if (b.id === 'pe' && o) { startEdit(o.id, false); return; }
  else if (b.id === 'pdel') { delSel(); return; }
  else if (b.id === 'pr' && o) { S.objs[f.pid] = S.objs[f.pid].filter((x) => x.id !== o.id); S.sel = null; drawObjs(f.pid); if (S.tool === 'edit') drawHits(f.pid); }
  if (f) { drawObjs(f.pid); commit(); }
  renderProps();
});
$('props').addEventListener('change', (e) => {
  const f = S.sel && findObj(S.sel), o = f?.o, t = e.target;
  const tgt = o || S.def;
  if (t.id === 'pc') { if (o) { if (o.type === 'text' && o.bg) o.bg = t.value; else o.color = t.value; } else if (S.tool === 'hl') S.def.hl = t.value; else S.def.color = t.value; }
  if (t.id === 'pf') tgt.font = t.value;
  if (t.id === 'ps') tgt.fs = clamp(+t.value || 12, 4, 300);
  if (t.id === 'pw') tgt.sw = clamp(+t.value || 2, 0.5, 30);
  if (f) { drawObjs(f.pid); commit(); }
  renderProps();
});

/* ---------- recherche ---------- */
const SR = { q: '', hits: [], i: -1 };
const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
async function runSearch(q) {
  SR.q = q; SR.hits = []; SR.i = -1;
  if (q.trim().length >= 2) {
    const nq = norm(q);
    for (const p of S.pages) {
      if (SR.q !== q) return;
      for (const L of await getLines(p)) {
        let ns = '', map = [];
        [...L.str].forEach((ch, i) => { const n = norm(ch); ns += n; for (let k = 0; k < n.length; k++) map.push(i); });
        let at = ns.indexOf(nq);
        const n = L.str.length || 1;
        while (at >= 0) {
          const a = map[at], b = map[at + nq.length - 1] + 1;
          SR.hits.push({ pid: p.id, x: L.x + L.w * a / n, y: L.top, w: L.w * (b - a) / n, h: L.h });
          at = ns.indexOf(nq, at + 1);
        }
      }
    }
  }
  if (SR.q !== q) return;
  if (SR.hits.length) {
    const ci = S.pages.findIndex((p) => p.id === S.cur);
    SR.i = Math.max(0, SR.hits.findIndex((h) => S.pages.findIndex((p) => p.id === h.pid) >= ci));
  }
  drawSearch(); goHit(0);
}
function drawSearch() {
  for (const [pid, c] of C) {
    const p = S.pages.find((x) => x.id === pid); if (!p) continue;
    c.srl.innerHTML = SR.hits.map((h, i) => h.pid !== pid ? '' :
      `<div class="${i === SR.i ? 'cur' : ''}" style="left:${h.x / p.w * 100}%;top:${h.y / p.h * 100}%;width:${h.w / p.w * 100}%;height:${h.h / p.h * 100}%"></div>`).join('');
  }
  $('qn').textContent = SR.q.trim().length >= 2 ? (SR.hits.length ? `${SR.i + 1} / ${SR.hits.length}` : '0') : '';
}
function goHit(step) {
  if (!SR.hits.length) return;
  SR.i = (SR.i + step + SR.hits.length) % SR.hits.length;
  drawSearch();
  const h = SR.hits[SR.i];
  C.get(h.pid)?.srl.querySelector('.cur')?.scrollIntoView({ block: 'center', inline: 'nearest' });
}
let qT;
$('q').addEventListener('input', (e) => { clearTimeout(qT); qT = setTimeout(() => runSearch(e.target.value), 250); });
$('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (SR.q !== e.target.value) runSearch(e.target.value); else goHit(e.shiftKey ? -1 : 1); } });
$('qNext').onclick = () => goHit(1); $('qPrev').onclick = () => goHit(-1);

/* ---------- images et signature ---------- */
function placeImage(dataUrl, wPt) {
  if (!S.pages.length) { toast('Ouvrez d\'abord un PDF'); return; }
  const im = new Image();
  im.onload = () => {
    const pid = S.cur || S.pages[0].id, p = S.pages.find((x) => x.id === pid);
    const key = uid(); S.imgs[key] = dataUrl;
    const w = Math.min(wPt, p.w * 0.8), h = w * im.naturalHeight / im.naturalWidth;
    const v = $('view').getBoundingClientRect(), r = C.get(pid).el.getBoundingClientRect();
    const c = toBase(pid, { clientX: r.left + r.width / 2, clientY: clamp(v.top + v.height / 2, r.top, r.bottom) });
    const o = { id: uid(), type: 'img', key, x: c.x - w / 2, y: clamp(c.y - h / 2, 0, p.h - h), w, h };
    (S.objs[pid] ||= []).push(o); setTool('select'); select(o.id); drawObjs(pid); commit();
    toast('Glissez l\'élément pour le placer, poignée pour la taille');
  };
  im.src = dataUrl;
}
$('fImg').onchange = (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    if (/image\/(png|jpeg)/.test(f.type)) { placeImage(rd.result, 220); return; }
    const im = new Image(); im.onload = () => {
      const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      cv.getContext('2d').drawImage(im, 0, 0); placeImage(cv.toDataURL('image/png'), 220);
    }; im.src = rd.result;
  };
  rd.readAsDataURL(f);
};
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* indisponible */ } } };
function openSignature() {
  if (!S.pages.length) { toast('Ouvrez d\'abord un PDF'); return; }
  const dlg = $('dlg'), saved = store.get('folio-sig');
  dlg.innerHTML = `<h2>Votre signature</h2>
    <div class="row tabs"><button id="sgD" aria-pressed="true">Dessiner</button><button id="sgT" aria-pressed="false">Taper</button>
    <span class="sep"></span><button id="sgK" data-c="#111111" aria-pressed="true">Noir</button><button id="sgB" data-c="#0b3d91" aria-pressed="false">Bleu</button></div>
    <input type="text" id="sgName" placeholder="Votre nom" hidden>
    <canvas class="pad" id="sgPad" width="1200" height="400"></canvas>
    <div class="row"><button id="sgClr">Effacer</button>${saved ? '<button id="sgOld">Utiliser ma signature enregistrée</button>' : ''}</div>
    <div class="row end"><button id="sgX">Annuler</button><button class="acc" id="sgOk">Placer la signature</button></div>`;
  dlg.showModal();
  const pad = $('sgPad'), g = pad.getContext('2d');
  let mode = 'draw', color = '#111111', drawing = false, inked = false, last = null;
  const clear = () => { g.clearRect(0, 0, pad.width, pad.height); inked = false; };
  const typed = () => {
    clear(); const t = $('sgName').value.trim(); if (!t) return;
    g.fillStyle = color; let fsz = 190; g.font = `600 ${fsz}px "Dancing Script", cursive`;
    while (g.measureText(t).width > pad.width - 80 && fsz > 40) { fsz -= 10; g.font = `600 ${fsz}px "Dancing Script", cursive`; }
    g.textBaseline = 'middle'; g.fillText(t, 40, pad.height / 2); inked = true;
  };
  const pos = (e) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
  pad.onpointerdown = (e) => { if (mode !== 'draw') return; drawing = true; last = pos(e); pad.setPointerCapture(e.pointerId); };
  pad.onpointermove = (e) => {
    if (!drawing) return; const q = pos(e);
    g.strokeStyle = color; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(...last); g.lineTo(...q); g.stroke(); last = q; inked = true;
  };
  pad.onpointerup = () => { drawing = false; };
  const tab = (m) => { mode = m; $('sgD').setAttribute('aria-pressed', m === 'draw'); $('sgT').setAttribute('aria-pressed', m === 'type'); $('sgName').hidden = m !== 'type'; clear(); if (m === 'type') { $('sgName').focus(); document.fonts?.load('600 40px "Dancing Script"').then(typed); } };
  $('sgD').onclick = () => tab('draw'); $('sgT').onclick = () => tab('type');
  $('sgName').oninput = typed;
  for (const b of [$('sgK'), $('sgB')]) b.onclick = () => { color = b.dataset.c; $('sgK').setAttribute('aria-pressed', b.id === 'sgK'); $('sgB').setAttribute('aria-pressed', b.id === 'sgB'); if (mode === 'type') typed(); };
  $('sgClr').onclick = clear;
  $('sgX').onclick = () => dlg.close();
  if (saved) $('sgOld').onclick = () => { dlg.close(); placeImage(saved, 160); };
  $('sgOk').onclick = () => {
    if (!inked) { toast('Signez d\'abord dans le cadre'); return; }
    const url = trimCanvas(pad); store.set('folio-sig', url); dlg.close(); placeImage(url, 160);
  };
}
function trimCanvas(cv) {
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) return cv.toDataURL('image/png');
  const pad = 8, o = document.createElement('canvas');
  o.width = x1 - x0 + pad * 2; o.height = y1 - y0 + pad * 2;
  o.getContext('2d').drawImage(cv, x0 - pad, y0 - pad, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}
function askPassword(wrong) {
  return new Promise((res) => {
    const dlg = $('dlg');
    dlg.innerHTML = `<h2>PDF protégé</h2><p>${wrong ? 'Mot de passe incorrect. Réessayez.' : 'Ce document demande un mot de passe pour l\'ouvrir.'}</p>
      <form method="dialog" id="pwF"><input type="password" id="pwI" autocomplete="off" aria-label="Mot de passe">
      <div class="row end"><button type="button" id="pwX">Annuler</button><button class="acc" type="submit">Ouvrir</button></div></form>`;
    dlg.showModal(); $('pwI').focus();
    $('pwF').onsubmit = (e) => { e.preventDefault(); const v = $('pwI').value; dlg.close(); res(v); };
    $('pwX').onclick = () => { dlg.close(); res(null); };
  });
}


/* ---------- effacement définitif ---------- */
// Une page "masquée" contient une zone Masquer ou une ligne corrigée (l'ancien texte est caché dessous).
const masked = (p) => (S.objs[p.id] || []).some((o) => o.type === 'wo' || o.cover);
// Zones dont l'ancien texte doit disparaître, et texte écrit dans Folio à reprendre tel quel.
function pageMasks(p) {
  const masks = [], extra = [];
  for (const o of (p && S.objs[p.id]) || []) {
    if (o.type === 'wo') masks.push(o);
    if (o.type !== 'text') continue;
    if (o.cover) masks.push(o.cover);
    const lines = o.text.split('\n'), pad = o.bg ? 4 : 0, wMax = Math.max(...lines.map((l) => l.length)) * o.fs * 0.6;
    masks.push({ x: o.x - pad, y: o.y - pad, w: wMax + pad * 2, h: lines.length * o.fs * 1.2 + pad * 2 });
    lines.forEach((l, k) => { if (l.trim()) extra.push({ x: o.x, base: o.y + FONTS[o.font].K * o.fs + k * o.fs * 1.2, w: l.length * o.fs * 0.5, fs: o.fs, str: l }); });
  }
  return { masks, extra };
}
// Reconstruit chaque page masquée à partir de son image (200 ppp) : tout ce qui était caché disparaît du fichier.
// Une couche de texte invisible garde le texte visible recherchable et copiable. Les autres pages sont copiées telles quelles.
async function redactPages(bytes) {
  const src = await PDFDocument.load(bytes);
  const task = pdfjs.getDocument({ data: bytes.slice(), standardFontDataUrl: V('./vendor/standard_fonts/'), wasmUrl: V('./vendor/wasm/'), isEvalSupported: false });
  try {
    const doc = await task.promise;
    const fin = await PDFDocument.create(), helv = await fin.embedFont(StandardFonts.Helvetica);
    for (const [i, p] of S.pages.entries()) {
      if (!masked(p)) { const [cp] = await fin.copyPages(src, [i]); fin.addPage(cp); continue; }
      toast(`Effacement définitif : page ${i + 1} / ${S.pages.length}`, 60000);
      const pg = await doc.getPage(i + 1);
      const vp = pg.getViewport({ scale: 1, rotation: p.irot }), rvp = pg.getViewport({ scale: 200 / 72, rotation: p.irot });
      const cv = document.createElement('canvas'); cv.width = Math.floor(rvp.width); cv.height = Math.floor(rvp.height);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvas: cv, viewport: rvp, annotationMode: pdfjs.AnnotationMode.ENABLE_STORAGE }).promise;
      const jpg = new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer());
      cv.width = cv.height = 0;
      const np = fin.addPage([vp.width, vp.height]);
      np.drawImage(await fin.embedJpg(jpg), { x: 0, y: 0, width: vp.width, height: vp.height });
      const { masks, extra } = pageMasks(p);
      for (const r of (await pageRows(pg, masks, p.irot, extra)).rows) {
        const s = safeText(helv, r.str.replace(/\t/g, ' '));
        if (!s.trim()) continue;
        const sq = clamp((Math.max(1, r.end - r.x) / Math.max(1, helv.widthOfTextAtSize(s, r.fs))) * 100, 10, 500);
        np.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible), setCharacterSqueeze(sq));
        np.drawText(s, { x: r.x, y: vp.height - r.base, size: r.fs, font: helv });
        np.pushOperators(popGraphicsState());
      }
      if (p.rot) np.setRotation(degrees(p.rot));
    }
    fin.setProducer('Folio'); fin.setCreator('Folio');
    return fin.save();
  } finally { task.destroy(); }
}
// Demande, si le document contient des zones masquées ou corrigées : true = effacement définitif, false = garder, null = annuler.
function askRedact() {
  const n = S.pages.filter(masked).length;
  if (!n) return Promise.resolve(false);
  return new Promise((res) => {
    const dlg = $('dlg');
    dlg.innerHTML = `<h2>Effacer définitivement le texte caché ?</h2>
      <p>${n} page${n > 1 ? 's contiennent' : ' contient'} des zones masquées ou du texte corrigé.</p>
      <label class="opt"><input type="radio" name="rd" value="1" checked><span><b>Effacement définitif</b> (recommandé pour les données confidentielles)<br>
        <small>Ces pages sont reconstruites à partir de leur image : ce qui est caché disparaît vraiment du fichier. Le texte visible reste recherchable.</small></span></label>
      <label class="opt"><input type="radio" name="rd" value="0"><span><b>Garder le texte d'origine en qualité vectorielle</b><br>
        <small>Le texte d'origine reste caché sous le cache et peut être récupéré par un logiciel.</small></span></label>
      <div class="row end"><button id="rdX">Annuler</button><button class="acc" id="rdOk">Continuer</button></div>`;
    dlg.showModal();
    let done = false;
    const fin = (v) => { if (done) return; done = true; dlg.close(); res(v); };
    $('rdX').onclick = () => fin(null);
    $('rdOk').onclick = () => fin(dlg.querySelector('[name=rd]:checked').value === '1');
    dlg.addEventListener('cancel', () => fin(null), { once: true });
  });
}

/* ---------- export : construire le PDF final ---------- */
async function buildPdf(opts = {}) {
  const out = await PDFDocument.create();
  const fonts = {};
  const font = async (o) => {
    const k = FONTS[o.font].std[(o.bold ? 1 : 0) + (o.italic ? 2 : 0)];
    return fonts[k] ||= await out.embedFont(StandardFonts[k]);
  };
  const imgs = {};
  const srcs = new Map();
  const src = async (docId) => {
    if (srcs.has(docId)) return srcs.get(docId);
    const d = S.docs.get(docId);
    const lib = await PDFDocument.load(d.bytes, { ignoreEncryption: true, updateMetadata: false });
    await fillForms(docId, d, lib);
    srcs.set(docId, lib); return lib;
  };
  for (const p of S.pages) {
    let page, vp = null;
    if (p.doc) {
      const [cp] = await out.copyPages(await src(p.doc), [p.index]);
      page = out.addPage(cp);
      vp = (await getPage(p.doc, p.index)).getViewport({ scale: 1 });
    } else page = out.addPage([p.w, p.h]);
    if (p.rot) page.setRotation(degrees((p.irot + p.rot) % 360));
    const P = vp ? (x, y) => vp.convertToPdfPoint(x, y) : (x, y) => [x, p.h - y];
    const rot = degrees(p.irot);
    for (const o of S.objs[p.id] || []) {
      if (o.type === 'text') {
        if (o.cover) { const [x, y] = P(o.cover.x, o.cover.y + o.cover.h); page.drawRectangle({ x, y, width: o.cover.w, height: o.cover.h, color: hex2rgb(o.cover.c), rotate: rot }); }
        const f = await font(o), lines = o.text.replace(/\t/g, '    ').split('\n').map((l) => safeText(f, l));
        const pad = o.bg ? 4 : 0, lh = o.fs * 1.2;
        if (o.bg) {
          const w = Math.max(...lines.map((l) => f.widthOfTextAtSize(l, o.fs))) + pad * 2, h = lines.length * lh + pad * 2;
          const [x, y] = P(o.x - pad, o.y - pad + h); page.drawRectangle({ x, y, width: w, height: h, color: hex2rgb(o.bg), rotate: rot });
        }
        lines.forEach((l, i) => {
          if (!l) return;
          const [x, y] = P(o.x, o.y + FONTS[o.font].K * o.fs + i * lh);
          page.drawText(l, { x, y, size: o.fs, font: f, color: hex2rgb(o.color), rotate: rot });
        });
      } else if (o.type === 'hl' || o.type === 'wo') {
        const [x, y] = P(o.x, o.y + o.h);
        page.drawRectangle({ x, y, width: o.w, height: o.h, color: hex2rgb(o.color), rotate: rot,
          ...(o.type === 'hl' ? { opacity: 0.45, blendMode: BlendMode.Multiply } : {}) });
      } else if (o.type === 'rect') {
        const [x, y] = P(o.x + o.sw / 2, o.y + o.h - o.sw / 2);
        page.drawRectangle({ x, y, width: Math.max(0, o.w - o.sw), height: Math.max(0, o.h - o.sw), borderColor: hex2rgb(o.color), borderWidth: o.sw, rotate: rot });
      } else if (o.type === 'ink') {
        const d = o.pts.map((q, i) => { const [x, y] = P(q[0], q[1]); return (i ? 'L' : 'M') + x.toFixed(2) + ' ' + (-y).toFixed(2); }).join(' ');
        page.drawSvgPath(d, { x: 0, y: 0, borderColor: hex2rgb(o.color), borderWidth: o.sw, borderLineCap: 1 });
      } else if (o.type === 'img') {
        const url = S.imgs[o.key];
        const im = imgs[o.key] ||= await (url.startsWith('data:image/png') ? out.embedPng(url) : out.embedJpg(url));
        const [x, y] = P(o.x, o.y + o.h);
        page.drawImage(im, { x, y, width: o.w, height: o.h, rotate: rot });
      }
    }
  }
  out.setProducer('Folio'); out.setCreator('Folio');
  const bytes = await out.save();
  return opts.redact && S.pages.some(masked) ? redactPages(bytes) : bytes;
}
function safeText(f, s) {
  let r = '';
  for (const ch of s) { try { f.encodeText(ch); r += ch; } catch { r += ch === '\u00a0' ? ' ' : '?'; } }
  return r;
}
async function fillForms(docId, d, lib) {
  const st = d.pdf.annotationStorage;
  if (!st.size) return;
  let form; try { form = lib.getForm(); } catch { return; }
  let any = false;
  for (let i = 0; i < d.pdf.numPages; i++) {
    const anns = await (await getPage(docId, i)).getAnnotations();
    for (const a of anns) {
      if (!a.fieldName) continue;
      const v = st.getRawValue(a.id); if (!v || v.value === undefined) continue;
      let f; try { f = form.getField(a.fieldName); } catch { continue; }
      try {
        if (f instanceof PDFTextField) f.setText(String(v.value));
        else if (f instanceof PDFCheckBox) v.value ? f.check() : f.uncheck();
        else if (f instanceof PDFRadioGroup) { if (v.value) f.select(a.buttonValue); }
        else if (f instanceof PDFDropdown || f instanceof PDFOptionList) {
          const opts = f.getOptions(), vals = [].concat(v.value).filter((x) => opts.includes(x));
          if (vals.length) f.select(f instanceof PDFDropdown ? vals[0] : vals);
        }
        any = true;
      } catch (e) { console.warn('champ', a.fieldName, e); }
    }
  }
  if (any) { try { form.flatten(); } catch { try { form.updateFieldAppearances(); } catch { /* laissé tel quel */ } } }
}

let downloads = null;
window.claude?.use?.('downloads').then((d) => { downloads = d; }).catch(() => {});
const MIME = { pdf: 'application/pdf', zip: 'application/zip', png: 'image/png', jpg: 'image/jpeg', txt: 'text/plain;charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
// Enregistre un fichier produit par Folio : boîte du système (bureau), téléchargement (navigateur) ou capacité Claude.
async function saveOut(name, bytes) {
  const type = MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream';
  if (desk) {
    try {
      const where = await desk.saveFile(name, bytes);
      if (where) { toast('Enregistré : ' + where, 4000); return true; }
      toast('Enregistrement annulé');
    } catch (e) { console.error(e); toast('Impossible d\'écrire le fichier'); }
    return false;
  }
  if (window.claude) {
    if (!downloads) { toast('Téléchargement indisponible dans cette vue. Ouvrez Folio depuis son lien.'); return false; }
    try { await downloads.save({ filename: name, data: new Blob([bytes], { type }) }); toast('Fichier enregistré'); return true; }
    catch (e) { toast(e?.code === 'declined' ? 'Enregistrement annulé' : 'Enregistrement impossible ici'); return false; }
  }
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const el = document.createElement('a'); el.href = url; el.download = name; document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('Fichier enregistré dans vos téléchargements'); return true;
}
async function save() {
  if (!S.pages.length) return;
  document.activeElement?.blur?.();
  const redact = await askRedact();
  if (redact === null) return;
  toast('Préparation du PDF…', 20000);
  let bytes;
  try { bytes = await buildPdf({ redact }); } catch (e) { console.error(e); toast('Erreur pendant l\'enregistrement'); return; }
  if (await saveOut(`${S.name}-modifie.pdf`, bytes)) setDirty(false);
}
async function print() {
  if (!S.pages.length) return;
  if (window.claude) { toast('Impression indisponible ici : enregistrez le PDF puis imprimez-le', 4000); return; }
  toast('Préparation de l\'impression…', 60000);
  // On imprime une image de chaque page du PDF final : marche dans tous les navigateurs et dans le logiciel de bureau.
  const task = pdfjs.getDocument({ data: await buildPdf(), standardFontDataUrl: V('./vendor/standard_fonts/'),
    wasmUrl: V('./vendor/wasm/'), isEvalSupported: false });
  const doc = await task.promise;
  const urls = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 2 });
    const cv = document.createElement('canvas'); cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    await pg.render({ canvas: cv, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE_STORAGE }).promise;
    urls.push(await new Promise((r) => cv.toBlob((b) => r(URL.createObjectURL(b)), 'image/jpeg', 0.92)));
  }
  task.destroy();
  const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
  document.body.appendChild(fr);
  const d = fr.contentDocument;
  d.open();
  d.write(`<!DOCTYPE html><html><head><title>${esc(S.name)}</title><style>@page{margin:0}html,body{margin:0}
    img{display:block;width:100vw;height:100vh;object-fit:contain;break-after:page;page-break-after:always}img:last-child{break-after:auto;page-break-after:auto}</style></head>
    <body>${urls.map((u) => `<img src="${u}">`).join('')}</body></html>`);
  d.close();
  await Promise.all([...d.images].map((im) => im.decode().catch(() => {})));
  toast('Impression lancée');
  fr.contentWindow.focus(); fr.contentWindow.print();
  setTimeout(() => { fr.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); }, 60000);
}
$('bSave').onclick = save; $('bPrint').onclick = print;
addEventListener('beforeunload', (e) => { if (dirty && !window.claude && !desk) e.preventDefault(); });
if (desk) {
  desk.onOpenFiles((items, append) => openItems(items.map((i) => ({ name: i.name, bytes: new Uint8Array(i.data) })), append));
  const cmds = { save, split: openSplit, convert: openConvert, print, undo, redo,
    zin: () => setZoom(S.zoom * 1.2), zout: () => setZoom(S.zoom / 1.2), fit: () => setZoom(fitZoom()),
    find: () => { $('q').focus(); $('q').select(); } };
  desk.onMenu((c) => cmds[c]?.());
  document.body.classList.add('desk');
  // boîtes de dialogue du système pour ouvrir et fusionner
  $('bOpen').onclick = () => desk.openDialog(false);
  $('bAdd').onclick = () => desk.openDialog(true);
}


/* ---------- diviser ---------- */
// "1-3, 5, 8-" -> [[0,1,2],[4],[7..n-1]]
function parseRanges(str, n) {
  const groups = [];
  for (const part of str.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)\s*(?:[-–à]\s*(\d*))?$/);
    if (!m) throw new Error(`« ${part} » n'est pas une plage valide`);
    const a = +m[1], b = m[2] === undefined ? a : m[2] === '' ? n : +m[2];
    if (a < 1 || b > n || a > b) throw new Error(`La plage « ${part} » sort des pages 1 à ${n}`);
    groups.push(Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
  }
  if (!groups.length) throw new Error('Indiquez au moins une plage, par exemple 1-3');
  return groups;
}
const groupLabel = (g) => g.length === 1 ? `page-${g[0] + 1}` : `pages-${g[0] + 1}-${g[g.length - 1] + 1}`;
function zipName(files, name) { let n = name, i = 2; while (files[n]) n = name.replace(/(\.\w+)$/, `-${i++}$1`); return n; }

function openSplit() {
  if (!S.pages.length) { toast('Ouvrez d\'abord un PDF'); return; }
  const n = S.pages.length, dlg = $('dlg');
  dlg.innerHTML = `<h2>Diviser le PDF</h2>
    <p>Le document compte ${n} page${n > 1 ? 's' : ''}. Vos modifications sont incluses dans les fichiers produits.</p>
    <label class="opt"><input type="radio" name="sm" value="each" checked> Une page par fichier <small>(${n} fichier${n > 1 ? 's' : ''})</small></label>
    <label class="opt"><input type="radio" name="sm" value="ranges"> Par plages de pages :
      <input type="text" id="spR" placeholder="Exemple : 1-3, 4-7, 8-" aria-label="Plages de pages" style="margin:0;flex:1;min-width:180px"></label>
    <label class="opt"><input type="radio" name="sm" value="every"> Un fichier toutes les
      <input type="number" id="spN" min="1" max="${n}" value="${Math.min(2, n)}" aria-label="Nombre de pages par fichier"> pages</label>
    <p>Pour <b>extraire</b> des pages, indiquez une seule plage (par exemple 4-6) : vous obtenez un seul PDF.</p>
    <p class="err" id="spMsg"></p>
    <div class="row end"><button id="spX">Annuler</button><button class="acc" id="spOk">Diviser</button></div>`;
  dlg.showModal();
  $('spR').onfocus = () => { dlg.querySelector('[value=ranges]').checked = true; };
  $('spN').onfocus = () => { dlg.querySelector('[value=every]').checked = true; };
  $('spX').onclick = () => dlg.close();
  $('spOk').onclick = () => {
    const mode = dlg.querySelector('[name=sm]:checked').value;
    let groups;
    try {
      if (mode === 'each') groups = S.pages.map((_, i) => [i]);
      else if (mode === 'ranges') groups = parseRanges($('spR').value, n);
      else {
        const k = Math.floor(+$('spN').value);
        if (!(k >= 1)) throw new Error('Indiquez un nombre de pages supérieur à 0');
        groups = []; for (let i = 0; i < n; i += k) groups.push(Array.from({ length: Math.min(k, n - i) }, (_, j) => i + j));
      }
    } catch (e) { $('spMsg').textContent = e.message; return; }
    dlg.close(); doSplit(groups);
  };
}
async function doSplit(groups) {
  try {
    const redact = await askRedact();
    if (redact === null) return;
    toast('Découpage du PDF…', 60000);
    const full = await PDFDocument.load(await buildPdf({ redact }));
    const files = {};
    for (const [i, g] of groups.entries()) {
      toast(`Découpage : fichier ${i + 1} / ${groups.length}`, 60000);
      const d = await PDFDocument.create();
      (await d.copyPages(full, g)).forEach((p) => d.addPage(p));
      files[zipName(files, `${S.name}-${groupLabel(g)}.pdf`)] = await d.save();
    }
    const names = Object.keys(files);
    if (names.length === 1) await saveOut(names[0], files[names[0]]);
    else await saveOut(`${S.name}-divise.zip`, fflate.zipSync(files, { level: 0 }));
  } catch (e) { console.error(e); toast('Erreur pendant la division'); }
}

/* ---------- convertir ---------- */
function openConvert() {
  const dlg = $('dlg'), has = S.pages.length > 0;
  const opts = [
    ['docx', 'Word modifiable', 'Le texte, à retravailler dans Word'],
    ['docxImg', 'Word fidèle', 'Chaque page en image, mise en page identique'],
    ['jpg', 'Images JPG', 'Une image par page, fichier léger'],
    ['png', 'Images PNG', 'Une image par page, qualité maximale'],
    ['txt', 'Texte brut (.txt)', 'Tout le texte, sans mise en forme'],
  ];
  dlg.innerHTML = `<h2>Convertir</h2>
    <h3>Ce PDF vers un autre format${has ? '' : ' (ouvrez d\'abord un PDF)'}</h3>
    <div class="cgrid">${opts.map(([k, t, d]) => `<button data-k="${k}"${has ? '' : ' disabled'}><b>${t}</b><span>${d}</span></button>`).join('')}</div>
    <div class="row"><label for="cvQ">Qualité des images :</label>
      <select id="cvQ"><option value="150">Normale (150 ppp)</option><option value="300">Haute (300 ppp)</option></select></div>
    <h3>Créer un PDF à partir d'autres fichiers</h3>
    <div class="cgrid">
      <button data-k="fromImg"><b>Images vers PDF</b><span>JPG, PNG, WebP… une image par page</span></button>
      <button data-k="fromTxt"><b>Texte vers PDF</b><span>Fichier .txt mis en page</span></button>
    </div>
    ${has ? `<label class="chk"><input type="checkbox" id="cvApp"${dirty ? ' checked' : ''}> Ajouter à la fin du document ouvert (sinon, il est remplacé)</label>` : ''}
    <div class="row end"><button id="cvX">Fermer</button></div>`;
  dlg.showModal();
  $('cvX').onclick = () => dlg.close();
  dlg.querySelector('.cgrid').parentElement.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => {
    const k = b.dataset.k, dpi = +$('cvQ').value, app = !!$('cvApp')?.checked;
    if (k === 'fromImg' || k === 'fromTxt') {
      const inp = $('fConv');
      inp.accept = k === 'fromImg' ? 'image/*' : '.txt,text/plain';
      inp.onchange = () => { const f = [...inp.files]; inp.value = ''; if (f.length) { dlg.close(); (k === 'fromImg' ? imagesToPdf : textToPdf)(f, app); } };
      inp.click(); return;
    }
    dlg.close(); convertTo(k, dpi);
  });
}

// Ouvre le PDF final (avec les modifications) dans pdf.js pour l'exporter.
async function finalDoc() {
  const task = pdfjs.getDocument({ data: await buildPdf(), standardFontDataUrl: V('./vendor/standard_fonts/'), wasmUrl: V('./vendor/wasm/'), isEvalSupported: false });
  return { task, doc: await task.promise };
}
async function pageImage(pg, dpi, type) {
  const vp = pg.getViewport({ scale: dpi / 72 });
  const cv = document.createElement('canvas'); cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  await pg.render({ canvas: cv, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE_STORAGE }).promise;
  const blob = await new Promise((r) => cv.toBlob(r, type, 0.9));
  cv.width = cv.height = 0;
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: vp.width, h: vp.height };
}
// Lignes de texte d'une page, de haut en bas ; les morceaux d'une même ligne éloignés sont séparés par une tabulation.
// masks : zones masquées ou corrigées dans Folio (coordonnées de la page sans rotation ajoutée) : leur ancien texte est ignoré.
async function pageRows(pg, masks = [], rot = pg.rotate, extra = []) {
  const vp = pg.getViewport({ scale: 1, rotation: rot }), tc = await pg.getTextContent();
  const its = [];
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;
    const tx = pdfjs.Util.transform(vp.transform, it.transform), fs = Math.hypot(tx[2], tx[3]);
    if (fs < 1 || Math.abs(Math.atan2(tx[1], tx[0])) > 0.02) continue;
    // Zones masquées : on retire chaque caractère qui touche une zone, même en partie (prudence).
    const top = tx[5] - fs * 0.8, bot = tx[5] + fs * 0.15, x0 = tx[4], w = it.width;
    const hit = masks.filter((m) => m.x < x0 + w && m.x + m.w > x0 && Math.min(bot, m.y + m.h) - Math.max(top, m.y) > fs * 0.2);
    if (!hit.length) { its.push({ x: x0, base: tx[5], w, fs, str: it.str }); continue; }
    const ch = [...it.str], cw = w / Math.max(1, ch.length);
    let run = null;
    ch.forEach((c, k) => {
      const a0 = x0 + k * cw, a1 = a0 + cw;
      if (hit.some((m) => m.x < a1 && m.x + m.w > a0)) { run = null; return; }
      if (!run) { run = { x: a0, base: tx[5], w: 0, fs, str: '' }; its.push(run); }
      run.str += c; run.w = a1 - run.x;
    });
  }
  its.splice(0, its.length, ...its.filter((t) => t.str.trim()), ...extra);
  its.sort((p, q) => Math.abs(p.base - q.base) < p.fs * 0.3 ? p.x - q.x : p.base - q.base);
  const rows = [];
  for (const it of its) {
    const R = rows[rows.length - 1];
    if (R && Math.abs(R.base - it.base) < R.fs * 0.3) {
      const gap = it.x - R.end;
      R.str += gap > R.fs * 2 ? '\t' : gap > R.fs * 0.12 && !/\s$/.test(R.str) && !/^\s/.test(it.str) ? ' ' : '';
      R.str += it.str; R.end = it.x + it.w; R.fs = Math.max(R.fs, it.fs);
    } else rows.push({ x: it.x, base: it.base, fs: it.fs, str: it.str, end: it.x + it.w });
  }
  rows.forEach((r) => { r.str = r.str.replace(/[ \u00a0]+/g, ' ').trim(); });
  return { rows: rows.filter((r) => r.str), w: vp.width, h: vp.height };
}
// Regroupe les lignes en paragraphes pour que le texte se remette en forme dans Word.
function toParas(rows, bodyFs) {
  const paras = [];
  const maxW = Math.max(1, ...rows.map((r) => r.end - r.x));
  rows.forEach((r, i) => {
    const P = paras[paras.length - 1], prev = rows[i - 1];
    const bullet = /^([•\-–·▪◦*]|\d{1,3}[.)]|[a-z][.)])\s/.test(r.str);
    const join = P && prev && !bullet && !r.str.includes('\t') && !prev.str.includes('\t')
      && r.base - prev.base < Math.max(prev.fs, r.fs) * 1.75
      && Math.abs(r.fs - prev.fs) < prev.fs * 0.15
      && !(/[.:!?»]$/.test(prev.str) && prev.end - prev.x < maxW * 0.8);
    if (join) {
      P.text = /[a-zàâçéèêëîïôûùüÿœ]-$/.test(P.text) && /^[a-zàâçéèêëîïôûùüÿœ]/.test(r.str) ? P.text.slice(0, -1) + r.str : P.text + ' ' + r.str;
    } else paras.push({ text: r.str, fs: r.fs, x: r.x, gapBefore: prev ? r.base - prev.base - prev.fs * 1.2 : 0, head: r.fs > bodyFs * 1.25 });
  });
  return paras;
}
const xml = (s) => esc(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
function buildDocx(bodyXml, images, pgW, pgH, margin) {
  const enc = (s) => fflate.strToU8(s);
  const files = {
    '[Content_Types].xml': enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`),
    '_rels/.rels': enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    'word/_rels/document.xml.rels': enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${images.map((_, i) => `<Relationship Id="rIdI${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/p${i + 1}.jpeg"/>`).join('')}</Relationships>`),
    'word/styles.xml': enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`),
    'word/document.xml': enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W_NS}><w:body>${bodyXml}<w:sectPr><w:pgSz w:w="${Math.round(pgW * 20)}" w:h="${Math.round(pgH * 20)}"${pgW > pgH ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`),
  };
  images.forEach((b, i) => { files[`word/media/p${i + 1}.jpeg`] = [b, { level: 0 }]; });
  return fflate.zipSync(files, { level: 6 });
}
async function convertTo(kind, dpi) {
  let task;
  try {
    toast('Préparation…', 60000);
    const r = await finalDoc(); task = r.task; const doc = r.doc, n = doc.numPages;
    const base = S.name;
    if (kind === 'jpg' || kind === 'png') {
      const type = kind === 'jpg' ? 'image/jpeg' : 'image/png', files = {};
      for (let i = 1; i <= n; i++) {
        toast(`Conversion en images : page ${i} / ${n}`, 60000);
        files[`${base}-page-${String(i).padStart(String(n).length, '0')}.${kind}`] = [(await pageImage(await doc.getPage(i), dpi, type)).bytes, { level: 0 }];
      }
      const names = Object.keys(files);
      if (n === 1) await saveOut(names[0], files[names[0]][0]);
      else await saveOut(`${base}-images.zip`, fflate.zipSync(files));
      return;
    }
    if (kind === 'docxImg') {
      const imgs = [], dims = [];
      for (let i = 1; i <= n; i++) {
        toast(`Conversion en Word : page ${i} / ${n}`, 60000);
        const im = await pageImage(await doc.getPage(i), dpi, 'image/jpeg'); imgs.push(im.bytes); dims.push([im.w * 72 / dpi, im.h * 72 / dpi]);
      }
      const [W, Hh] = dims[0];
      const body = dims.map(([w, h], i) => {
        const k = Math.min(W / w, Hh / h) * 0.995, cx = Math.round(w * k * 12700), cy = Math.round(h * k * 12700);
        return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i + 1}" name="Page ${i + 1}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${i + 1}" name="p${i + 1}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdI${i + 1}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
      }).join('');
      await saveOut(`${base}.docx`, buildDocx(body, imgs, W, Hh, 0));
      return;
    }
    // texte : .txt et Word modifiable
    const pages = [];
    for (let i = 1; i <= n; i++) {
      toast(`Lecture du texte : page ${i} / ${n}`, 60000);
      const sp = S.pages[i - 1], { masks, extra } = pageMasks(sp);
      pages.push(await pageRows(await doc.getPage(i), masks, sp ? sp.irot : undefined, extra));
    }
    if (!pages.some((p) => p.rows.length)) {
      toast('Ce PDF ne contient pas de texte (document scanné ?). Choisissez « Word fidèle » ou « Images ».', 6000); return;
    }
    if (kind === 'txt') {
      const txt = pages.map((p, i) => (n > 1 ? `--- Page ${i + 1} ---\n` : '') + p.rows.map((r) => r.str).join('\n')).join('\n\n') + '\n';
      await saveOut(`${base}.txt`, fflate.strToU8('\ufeff' + txt.replace(/\n/g, '\r\n')));
      return;
    }
    const sizes = new Map();
    pages.forEach((p) => p.rows.forEach((r) => { const k = Math.round(r.fs); sizes.set(k, (sizes.get(k) || 0) + r.str.length); }));
    const bodyFs = [...sizes.entries()].sort((p, q) => q[1] - p[1])[0][0];
    const margin = 1134; // 2 cm
    const body = pages.map((p, pi) => {
      const minX = Math.min(...p.rows.map((r) => r.x), 1e9);
      const paras = toParas(p.rows, bodyFs);
      const out = paras.map((P) => {
        const ind = P.x - minX > 8 ? `<w:ind w:left="${Math.round((P.x - minX) * 20)}"/>` : '';
        const before = P.gapBefore > P.fs * 0.8 ? `<w:spacing w:before="${Math.min(600, Math.round(P.gapBefore * 10))}"/>` : '';
        const sz = Math.max(12, Math.round(P.fs * 2));
        const rpr = `<w:rPr>${P.head ? '<w:b/>' : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>`;
        const runs = P.text.split('\t').map((t, i) => `${i ? `<w:r>${rpr}<w:tab/></w:r>` : ''}<w:r>${rpr}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`).join('');
        return `<w:p><w:pPr>${before}${ind}</w:pPr>${runs}</w:p>`;
      }).join('');
      return out + (pi < pages.length - 1 ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '');
    }).join('');
    await saveOut(`${base}.docx`, buildDocx(body, [], pages[0].w, pages[0].h, margin));
  } catch (e) { console.error(e); toast('Erreur pendant la conversion'); }
  finally { task?.destroy(); }
}
async function imagesToPdf(files, append) {
  try {
    files = files.filter((f) => f.type.startsWith('image/')).sort((p, q) => p.name.localeCompare(q.name, 'fr', { numeric: true }));
    if (!files.length) { toast('Choisissez des images'); return; }
    const d = await PDFDocument.create();
    for (const [i, f] of files.entries()) {
      toast(`Création du PDF : image ${i + 1} / ${files.length}`, 60000);
      let bytes = new Uint8Array(await f.arrayBuffer()), img;
      if (f.type === 'image/jpeg') img = await d.embedJpg(bytes);
      else if (f.type === 'image/png') img = await d.embedPng(bytes);
      else {
        const bm = await createImageBitmap(f);
        const cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; cv.getContext('2d').drawImage(bm, 0, 0);
        img = await d.embedPng(new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/png'))).arrayBuffer()));
      }
      const land = img.width > img.height, W = land ? 841.89 : 595.28, Hh = land ? 595.28 : 841.89, m = 20;
      const k = Math.min((W - 2 * m) / img.width, (Hh - 2 * m) / img.height, 1.5);
      const p = d.addPage([W, Hh]);
      p.drawImage(img, { x: (W - img.width * k) / 2, y: (Hh - img.height * k) / 2, width: img.width * k, height: img.height * k });
    }
    await openItems([{ name: files.length === 1 ? files[0].name.replace(/\.\w+$/, '.pdf') : 'images.pdf', bytes: await d.save() }], append);
    toast('PDF créé : vérifiez-le puis cliquez sur Enregistrer', 4000);
  } catch (e) { console.error(e); toast('Impossible de lire une des images'); }
}
async function textToPdf(files, append) {
  try {
    const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
    const W = 595.28, Hh = 841.89, m = 56, size = 11, lh = size * 1.45;
    for (const file of files) {
      const text = (await file.text()).replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
      let p = d.addPage([W, Hh]), y = Hh - m;
      const line = (s) => { if (y < m) { p = d.addPage([W, Hh]); y = Hh - m; } if (s) p.drawText(s, { x: m, y, size, font: f }); y -= lh; };
      for (const para of text.split('\n')) {
        const words = safeText(f, para).split(' ');
        let cur = '';
        for (const w of words) {
          const t = cur ? cur + ' ' + w : w;
          if (f.widthOfTextAtSize(t, size) <= W - 2 * m) cur = t;
          else { line(cur); cur = w; }
        }
        line(cur);
      }
    }
    await openItems([{ name: files[0].name.replace(/\.\w+$/, '') + '.pdf', bytes: await d.save() }], append);
    toast('PDF créé : vérifiez-le puis cliquez sur Enregistrer', 4000);
  } catch (e) { console.error(e); toast('Impossible de lire ce fichier texte'); }
}
$('bSplit').onclick = openSplit;
$('bConv').onclick = openConvert;

/* ---------- clavier ---------- */
addEventListener('keydown', (e) => {
  const typing = e.target.closest?.('input,textarea,select,[contenteditable]');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
  if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); $('q').focus(); $('q').select(); return; }
  if (typing) return;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { e.preventDefault(); delSel(); return; }
  if (e.key === 'Escape') { if (S.sel) select(null); else setTool('select'); return; }
  if (e.key === 'Enter' && S.sel) { const f = findObj(S.sel); if (f?.o.type === 'text') { e.preventDefault(); startEdit(S.sel, false); } return; }
  if (S.sel && e.key.startsWith('Arrow')) {
    const f = findObj(S.sel), st = e.shiftKey ? 10 : 1, dx = { ArrowLeft: -st, ArrowRight: st }[e.key] || 0, dy = { ArrowUp: -st, ArrowDown: st }[e.key] || 0;
    if (f.o.type === 'ink') f.o.pts = f.o.pts.map((q) => [q[0] + dx, q[1] + dy]); else { f.o.x += dx; f.o.y += dy; }
    e.preventDefault(); drawObjs(f.pid); commit(); return;
  }
  if (mod || e.altKey) return;
  const k = { v: 'select', e: 'edit', t: 'text', n: 'note', h: 'hl', d: 'ink', r: 'rect', b: 'wo' }[e.key.toLowerCase()];
  if (k) setTool(k);
});

/* ---------- document d'exemple ---------- */
async function demo() {
  const d = await PDFDocument.create();
  const hv = await d.embedFont(StandardFonts.Helvetica), hb = await d.embedFont(StandardFonts.HelveticaBold), tr = await d.embedFont(StandardFonts.TimesRoman);
  const ink = rgb(0.1, 0.06, 0.12), mut = rgb(0.4, 0.36, 0.44), rose = rgb(0.82, 0.22, 0.42);
  const p1 = d.addPage([595.28, 841.89]);
  p1.drawRectangle({ x: 0, y: 781.89, width: 595.28, height: 60, color: rgb(0.1, 0.06, 0.12) });
  p1.drawText('Document d\'exemple', { x: 50, y: 805, size: 22, font: hb, color: rgb(1, 1, 1) });
  p1.drawText('Folio', { x: 480, y: 805, size: 22, font: hb, color: rgb(1, 0.56, 0.64) });
  const para = (pg, lines, y, f = hv, size = 12, color = ink) => { lines.forEach((l, i) => pg.drawText(l, { x: 50, y: y - i * size * 1.45, size, font: f, color })); };
  p1.drawText('Essayez les outils sur ce document', { x: 50, y: 730, size: 18, font: hb, color: ink });
  para(p1, [
    '1. Choisissez l\'outil « Modifier le texte » (crayon, touche E), puis cliquez sur cette',
    '    phrase pour la corriger. Il y a une erreeur volontaire dans ce mot à réparer.',
    '2. Surlignez une ligne, dessinez, ajoutez une note ou un rectangle.',
    '3. Remplissez le petit formulaire ci-dessous avec l\'outil Sélection.',
    '4. Signez en bas de page, puis réorganisez les pages dans la colonne de gauche.',
    '5. Enregistrez : vous obtenez un vrai fichier PDF avec toutes vos modifications.',
  ], 695);
  p1.drawText('Formulaire', { x: 50, y: 560, size: 14, font: hb, color: rose });
  const form = d.getForm();
  p1.drawText('Nom et prénom', { x: 50, y: 530, size: 11, font: hv, color: mut });
  const tf = form.createTextField('nom'); tf.addToPage(p1, { x: 160, y: 522, width: 260, height: 22, borderWidth: 0.8, borderColor: mut });
  p1.drawText('Date', { x: 50, y: 495, size: 11, font: hv, color: mut });
  const tdt = form.createTextField('date'); tdt.addToPage(p1, { x: 160, y: 487, width: 120, height: 22, borderWidth: 0.8, borderColor: mut });
  const cb = form.createCheckBox('accord'); cb.addToPage(p1, { x: 50, y: 452, width: 14, height: 14, borderWidth: 0.8, borderColor: mut });
  p1.drawText('J\'ai lu et j\'accepte les conditions', { x: 72, y: 454, size: 11, font: hv, color: ink });
  p1.drawText('Signature :', { x: 330, y: 150, size: 11, font: hv, color: mut });
  p1.drawLine({ start: { x: 330, y: 100 }, end: { x: 545, y: 100 }, thickness: 0.8, color: mut });
  p1.drawText('Contenu d\'exemple généré par Folio.', { x: 50, y: 40, size: 9, font: hv, color: mut });
  const p2 = d.addPage([595.28, 841.89]);
  p2.drawText('Page 2 : un texte en serif', { x: 50, y: 770, size: 20, font: hb, color: ink });
  para(p2, [
    'Les polices serif comme celle-ci sont reconnues : quand vous corrigez une ligne,',
    'Folio garde la même famille de police, la même taille et la même couleur.',
    'Utilisez la recherche en haut de l\'écran pour retrouver le mot « police ».',
    'Vous pouvez aussi masquer une zone entière avec l\'outil gomme.',
  ], 730, tr, 13);
  return d.save();
}

/* ---------- démarrage ---------- */
setTool('select'); updUndo();
(async () => {
  try {
    const bytes = await demo();
    S.pages = await loadDoc(bytes, 'exemple.pdf'); S.name = 'exemple';
    H.last = snap(); S.zoom = fitZoom(); rebuild();
  } catch (e) { console.error(e); $('empty').hidden = false; }
  desk?.ready(); // le logiciel de bureau peut maintenant envoyer le PDF ouvert par double-clic
})();
