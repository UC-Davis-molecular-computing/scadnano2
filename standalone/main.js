// The standalone program: a window that shows the app without a network. It has the same files as https://scadnano.org/2/.
//
// They come from app://scadnano/ instead of file://, where the browser gives a page neither modules nor `fetch`. The address
// must stay the same, because the designs and settings that users have saved belong to it.

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, dialog, Menu, protocol, session, shell } from 'electron';

const ORIGIN = 'app://scadnano';
const FILES = path.join(import.meta.dirname, app.isPackaged ? 'dist' : '../dist');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png',
  // shown as text
  '.sc': 'text/plain', '.md': 'text/plain', '.txt': 'text/plain',
};
/** Only the program's own files, and oxView, which is on the web. Svelte and Bits UI set styles of elements. */
const POLICY = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-src https://sulcgroup.github.io; "
  + "object-src 'none'; base-uri 'none'; form-action 'none'";
/** Everything else, such as the camera, is refused, and all of it for oxView. */
const ALLOWED = ['fileSystem', 'clipboard-read', 'clipboard-sanitized-write'];

const isOwn = (url) => !!url && (url === ORIGIN || url.startsWith(`${ORIGIN}/`));

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.enableSandbox();

async function serve(request) {
  const { pathname } = new URL(request.url);
  try {
    if (!isOwn(request.url)) throw new Error('of another host');
    const file = path.join(FILES, decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(FILES + path.sep)) throw new Error('not one of the program');
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
    return new Response(await readFile(file), {
      headers: { 'Content-Type': type.startsWith('text/') ? `${type}; charset=utf-8` : type, 'Content-Security-Policy': POLICY, 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return new Response(`There is no file ${pathname}.`, { status: 404, statusText: 'Not Found' });
  }
}

/** The downloads not yet reported. */
let running = 0;
/** What came of those that belong together, such as the two files of an oxDNA export. */
let ended = [];
const taken = new Set();

/**
 * Puts it into the Downloads folder, as browsers do, and says so. Electron would ask where, without telling the page if the
 * user cancels, which then takes the design for saved.
 */
function download(_, item, contents) {
  const { name, ext } = path.parse(item.getFilename()), folder = app.getPath('downloads');
  let file = path.join(folder, name + ext);
  for (let i = 1; existsSync(file) || taken.has(file); i++) file = path.join(folder, `${name} (${i})${ext}`);
  taken.add(file);
  item.setSavePath(file);
  running++;
  item.once('done', (_, state) => {
    running--;
    taken.delete(file);
    ended.push({ file, isSaved: state === 'completed' });
    // the next one may only be starting
    setTimeout(() => { if (running === 0 && ended.length > 0) void report(BrowserWindow.fromWebContents(contents)); }, 300);
  });
}

async function report(window) {
  const files = ended, failed = files.filter(({ isSaved }) => !isSaved);
  ended = [];
  const names = (some) => some.map(({ file }) => path.basename(file)).join(' and ');
  const options = failed.length > 0
    ? { type: 'error', message: `Could not save ${names(failed)} in the Downloads folder.`, buttons: ['OK'] }
    : { type: 'info', message: `Saved ${names(files)} in the Downloads folder.`, buttons: ['OK', 'Show in folder'], cancelId: 0, noLink: true };
  // it may be closed by now
  const { response } = await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options));
  if (response === 1) shell.showItemInFolder(files[0].file);
}

/** Web pages open in the user's browser. */
function openOutside(url) {
  if (/^https?:/.test(url)) void shell.openExternal(url);
}

function openWindow(url = `${ORIGIN}/`) {
  const window = new BrowserWindow({
    width: 1400, height: 900, show: false,
    // for Linux; on Windows and Macs, the program has it
    icon: path.join(import.meta.dirname, 'icon.png'),
    // without the spellchecker, which would download its dictionaries
    webPreferences: { spellcheck: false },
  });
  // the app has its own menus, but the shortcuts of this one work also while it is hidden
  window.setMenuBarVisibility(false);
  window.once('ready-to-show', () => window.show());
  void window.loadURL(url);
}

app.on('web-contents-created', (_, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    // the licenses
    if (isOwn(url)) openWindow(url);
    else openOutside(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event) => {
    if (isOwn(event.url)) return;
    event.preventDefault();
    openOutside(event.url);
  });
  // Browsers ask this themselves, but Electron would just not close the window.
  contents.on('will-prevent-unload', (event) => {
    const answer = dialog.showMessageBoxSync(BrowserWindow.fromWebContents(contents), {
      type: 'warning', message: 'The design has changes that are not saved. Leave anyway?', buttons: ['Leave', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true,
    });
    if (answer === 0) event.preventDefault();
  });
});

const isMac = process.platform === 'darwin';
const newWindow = { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => openWindow() };
/** Not `editMenu`, which has another shortcut for pasting without styles than Chrome. The app uses Chrome's for Autopaste. */
const editMenu = {
  label: 'Edit', submenu: [
    { role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
    { role: 'pasteAndMatchStyle', accelerator: 'Cmd+Shift+V' }, { role: 'delete' }, { role: 'selectAll' },
  ],
};
/** Not `viewMenu`, where zooming in needs Shift on many keyboards. */
const viewMenu = {
  label: 'View', submenu: [
    { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' },
    { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'CmdOrCtrl+=', visible: false, acceleratorWorksWhenHidden: true }, { role: 'zoomOut' },
    { type: 'separator' }, { role: 'togglefullscreen' },
  ],
};
/** Macs show it at the top of the screen, and need the Edit menu for the shortcuts of text fields. */
const menu = Menu.buildFromTemplate([
  ...isMac ? [{ role: 'appMenu' }] : [],
  { label: 'File', submenu: [newWindow, { type: 'separator' }, { role: isMac ? 'close' : 'quit' }] },
  ...isMac ? [editMenu] : [],
  viewMenu,
  { role: 'windowMenu' },
]);

function start() {
  protocol.handle('app', serve);
  session.defaultSession.setPermissionCheckHandler((_, permission, origin) => ALLOWED.includes(permission) && isOwn(origin));
  session.defaultSession.setPermissionRequestHandler((_, permission, answer, { requestingUrl }) => answer(ALLOWED.includes(permission) && isOwn(requestingUrl)));
  session.defaultSession.on('will-download', download);
  // Chromium keeps pages away from some folders, such as the one for temporary files, where mail programs put attachments.
  // Without an answer, opening a file there would do nothing.
  session.defaultSession.on('file-system-access-restricted', (_, { origin, isDirectory }, answer) => answer(isOwn(origin) && !isDirectory ? 'allow' : 'deny'));
  Menu.setApplicationMenu(menu);
  openWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) openWindow(); });
}

// Starting the program again opens another window of the one that runs, because two could not share what is saved.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => openWindow());
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
  // not `await`, because Electron is ready only after this file has run to its end
  void app.whenReady().then(start);
} else {
  app.quit();
}
