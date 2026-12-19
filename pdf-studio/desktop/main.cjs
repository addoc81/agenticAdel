// Folio, logiciel de bureau : fenêtre Electron qui affiche l'application web du dossier parent.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, net, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
let win = null;
let dirty = false;
let ready = false;
let lastDir = null;
const pending = []; // PDF reçus avant que la fenêtre soit prête

// Protocole interne folio:// pour servir les fichiers de l'application (modules JS et worker inclus).
protocol.registerSchemesAsPrivileged([{ scheme: 'folio', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();

const pdfArgs = (argv) => argv.slice(1).filter((a) => /\.pdf$/i.test(a) && !a.startsWith('-'));

async function readPdfs(paths) {
  const items = [];
  for (const p of paths) {
    try { items.push({ name: path.basename(p), data: await fs.readFile(p) }); lastDir = path.dirname(p); }
    catch (e) { dialog.showErrorBox('Folio', `Impossible de lire ${p}\n${e.message}`); }
  }
  return items;
}
async function sendFiles(paths, append = false) {
  const items = await readPdfs(paths);
  if (!items.length) return;
  if (ready && win) { win.webContents.send('open-files', items, append); win.show(); win.focus(); }
  else pending.push({ items, append });
}
async function openDialog(append) {
  const r = await dialog.showOpenDialog(win, {
    title: append ? 'Ajouter des PDF à la fin du document' : 'Ouvrir un PDF',
    defaultPath: lastDir || app.getPath('documents'),
    filters: [{ name: 'Documents PDF', extensions: ['pdf'] }],
    properties: append ? ['openFile', 'multiSelections'] : ['openFile'],
  });
  if (!r.canceled) await sendFiles(r.filePaths, append);
}
const send = (cmd) => win?.webContents.send('menu', cmd);

function buildMenu() {
  const mac = process.platform === 'darwin';
  const t = [
    ...(mac ? [{ label: 'Folio', submenu: [{ role: 'about', label: 'À propos de Folio' }, { type: 'separator' }, { role: 'hide', label: 'Masquer Folio' }, { role: 'hideOthers', label: 'Masquer les autres' }, { type: 'separator' }, { role: 'quit', label: 'Quitter Folio' }] }] : []),
    { label: 'Fichier', submenu: [
      { label: 'Ouvrir…', accelerator: 'CmdOrCtrl+O', click: () => openDialog(false) },
      { label: 'Fusionner des PDF…', accelerator: 'CmdOrCtrl+Shift+O', click: () => openDialog(true) },
      { type: 'separator' },
      { label: 'Diviser le PDF…', click: () => send('split') },
      { label: 'Convertir…', click: () => send('convert') },
      { type: 'separator' },
      { label: 'Enregistrer sous…', accelerator: 'CmdOrCtrl+S', registerAccelerator: false, click: () => send('save') },
      { label: 'Imprimer…', accelerator: 'CmdOrCtrl+P', click: () => send('print') },
      ...(mac ? [] : [{ type: 'separator' }, { role: 'quit', label: 'Quitter' }]),
    ] },
    { label: 'Édition', submenu: [
      { label: 'Annuler', accelerator: 'CmdOrCtrl+Z', registerAccelerator: false, click: () => send('undo') },
      { label: 'Rétablir', accelerator: 'CmdOrCtrl+Y', registerAccelerator: false, click: () => send('redo') },
      { type: 'separator' },
      { role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' },
      { role: 'selectAll', label: 'Tout sélectionner' },
      { type: 'separator' },
      { label: 'Rechercher', accelerator: 'CmdOrCtrl+F', registerAccelerator: false, click: () => send('find') },
    ] },
    { label: 'Affichage', submenu: [
      { label: 'Zoom avant', accelerator: 'CmdOrCtrl+=', click: () => send('zin') },
      { label: 'Zoom arrière', accelerator: 'CmdOrCtrl+-', click: () => send('zout') },
      { label: 'Ajuster à la largeur', accelerator: 'CmdOrCtrl+0', click: () => send('fit') },
      { type: 'separator' },
      { role: 'togglefullscreen', label: 'Plein écran' },
      { role: 'toggleDevTools', label: 'Outils de développement' },
    ] },
    { label: 'Aide', submenu: [
      { label: 'À propos de Folio', click: () => dialog.showMessageBox(win, { type: 'info', title: 'Folio', message: `Folio ${app.getVersion()}`,
        detail: 'Éditeur PDF. Vos fichiers restent sur votre ordinateur.\nAffichage : pdf.js (Mozilla, Apache 2.0). Écriture : pdf-lib (MIT). Polices : SIL OFL / Apache 2.0.' }) },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 720, minHeight: 500, show: false,
    title: 'Folio', backgroundColor: '#1a0f1f', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, spellcheck: true },
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL('folio://app/index.html');
  // Liens externes : navigateur du système. Aucune autre navigation dans la fenêtre.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('folio://')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  win.on('close', (e) => {
    if (!dirty) return;
    const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Quitter sans enregistrer', 'Annuler'], defaultId: 1, cancelId: 1,
      title: 'Folio', message: 'Des modifications ne sont pas enregistrées.', detail: 'Choisissez Annuler, puis Enregistrer, pour les garder.' });
    if (r === 1) e.preventDefault();
  });
  win.on('closed', () => { win = null; ready = false; });
}

const KINDS = { pdf: 'Document PDF', zip: 'Archive ZIP', docx: 'Document Word', png: 'Image PNG', jpg: 'Image JPEG', txt: 'Fichier texte' };
ipcMain.handle('save-file', async (_e, name, bytes) => {
  const ext = (path.extname(String(name)).slice(1) || 'pdf').toLowerCase();
  if (!KINDS[ext]) throw new Error('Type de fichier non pris en charge');
  const r = await dialog.showSaveDialog(win, { title: 'Enregistrer', defaultPath: path.join(lastDir || app.getPath('documents'), path.basename(String(name))),
    filters: [{ name: KINDS[ext], extensions: [ext] }] });
  if (r.canceled || !r.filePath) return null;
  const file = r.filePath.toLowerCase().endsWith('.' + ext) ? r.filePath : r.filePath + '.' + ext;
  await fs.writeFile(file, Buffer.from(bytes));
  lastDir = path.dirname(file);
  if (ext === 'pdf') app.addRecentDocument(file);
  return file;
});
ipcMain.handle('open-dialog', (_e, append) => openDialog(!!append));
ipcMain.on('set-dirty', (_e, v) => { dirty = !!v; win?.setDocumentEdited?.(dirty); });
ipcMain.on('ready', () => {
  ready = true;
  for (const p of pending.splice(0)) win.webContents.send('open-files', p.items, p.append);
});

app.on('second-instance', (_e, argv) => { sendFiles(pdfArgs(argv)); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('open-file', (e, p) => { e.preventDefault(); sendFiles([p]); }); // macOS : double-clic sur un PDF

app.whenReady().then(() => {
  protocol.handle('folio', (req) => {
    const u = new URL(req.url);
    const file = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
    if (!file.startsWith(ROOT + path.sep) || file.includes(`${path.sep}desktop${path.sep}`)) return new Response('Interdit', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  buildMenu();
  createWindow();
  sendFiles(pdfArgs(process.argv));
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
