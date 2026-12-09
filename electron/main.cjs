// Cadencia como app de escritorio (Electron).
// Arranca el servidor local (el mismo de `npm start`) con el Node que trae Electron, compila la interfaz
// si cambió el código y abre la ventana. Al cerrar, el servidor guarda los proyectos y se apaga.
const { app, BrowserWindow, dialog, shell, screen } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..');
const DEV = process.argv.includes('--dev');
const PORT = Number(process.env.CADENCIA_PORT || 4717);
const API = `http://127.0.0.1:${PORT}`;
const ICON = path.join(ROOT, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
/** owner/repo de GitHub, sacado de package.json → repository */
const REPO = String(PKG.repository?.url ?? PKG.repository ?? '').replace(/^.*github\.com[/:]/, '').replace(/\.git$/, '');

app.setName('Cadencia');
if (process.platform === 'win32') app.setAppUserModelId('app.cadencia.editor');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let server = null;
let win = null;
let splash = null;
let quitting = false;

const logDir = path.join(app.getPath('userData'), 'logs');
fs.mkdirSync(logDir, { recursive: true });
const logFile = path.join(logDir, 'servidor.log');

/** Ejecuta un script de Node con el Node de Electron. */
function node(args, opts = {}) {
  return spawn(process.execPath, args, {
    cwd: ROOT,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CADENCIA_PORT: String(PORT), ...(opts.env || {}) },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function get(url, timeout = 1500) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout }, (res) => {
      res.resume();
      resolve(res.statusCode && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitFor(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await get(url)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/** Fecha del archivo más reciente de una carpeta (recursivo). */
function newest(p) {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  let m = 0;
  for (const f of fs.readdirSync(p)) m = Math.max(m, newest(path.join(p, f)));
  return m;
}

/** La interfaz compilada (dist/) está al día con el código? */
function buildIsFresh() {
  const built = path.join(ROOT, 'dist', 'index.html');
  if (!fs.existsSync(built)) return false;
  const src = Math.max(newest(path.join(ROOT, 'src')), newest(path.join(ROOT, 'shared')), newest(path.join(ROOT, 'index.html')), newest(path.join(ROOT, 'vite.config.ts')));
  return fs.statSync(built).mtimeMs >= src;
}

function build() {
  return new Promise((resolve, reject) => {
    setSplash('Preparando la interfaz (solo la primera vez o tras actualizar)…');
    const p = node([path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'warn']);
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim().split('\n').slice(-6).join('\n') || 'No se pudo compilar la interfaz'))));
  });
}

function startServer() {
  setSplash('Arrancando el motor de edición…');
  const log = fs.createWriteStream(logFile, { flags: 'w' });
  server = node(['--import', 'tsx', path.join(ROOT, 'server', 'index.ts')]);
  server.stdout.pipe(log);
  server.stderr.pipe(log);
  server.on('exit', (code) => {
    server = null;
    if (!quitting) {
      dialog.showErrorBox('Cadencia se detuvo', `El servidor de Cadencia se cerró inesperadamente (código ${code}).\n\nDetalles en:\n${logFile}`);
      app.quit();
    }
  });
}

function setSplash(msg) {
  if (splash && !splash.isDestroyed()) splash.webContents.executeJavaScript(`document.getElementById('m').textContent=${JSON.stringify(msg)}`).catch(() => {});
}

function showSplash() {
  splash = new BrowserWindow({ width: 420, height: 240, frame: false, resizable: false, show: false, backgroundColor: '#0c0b0e', icon: ICON, skipTaskbar: false, title: 'Cadencia' });
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-items:center;background:#0c0b0e;color:#f3f0f5;font-family:'Segoe UI',system-ui,sans-serif;-webkit-app-region:drag">
  <div style="text-align:center"><div style="font-size:34px;font-weight:800;letter-spacing:-.04em">cadencia</div>
  <div style="display:flex;gap:5px;justify-content:center;margin:16px 0 14px">${[10, 22, 30, 18, 26, 12]
    .map((h, i) => `<span style="width:5px;height:${h}px;border-radius:3px;background:${i % 2 ? '#b48cf2' : '#f2766a'};animation:b 1s ${i * 0.12}s ease-in-out infinite alternate"></span>`)
    .join('')}</div>
  <div id="m" style="font-size:12.5px;color:#aaa4b2">Abriendo…</div></div>
  <style>body>div>div:nth-child(2){align-items:center;height:34px}@keyframes b{to{transform:scaleY(.35)}}</style></body>`;
  splash.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  splash.once('ready-to-show', () => splash && splash.show());
}

function windowState() {
  try {
    return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'ventana.json'), 'utf8'));
  } catch {
    return null;
  }
}

function createWindow(url) {
  const saved = windowState();
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: saved?.width ?? Math.min(1600, area.width),
    height: saved?.height ?? Math.min(980, area.height),
    x: saved?.x,
    y: saved?.y,
    minWidth: 1100,
    minHeight: 680,
    show: false,
    backgroundColor: '#0c0b0e',
    title: 'Cadencia',
    icon: ICON,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.removeMenu();
  if (saved?.maximized) win.maximize();
  // los enlaces externos (GitHub, ElevenLabs…) se abren en el navegador
  win.webContents.setWindowOpenHandler(({ url: u }) => {
    if (/^https?:\/\//.test(u)) shell.openExternal(u);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, u) => {
    if (!u.startsWith(url)) {
      e.preventDefault();
      if (/^https?:\/\//.test(u)) shell.openExternal(u);
    }
  });
  // atajos de la app (sin menú): F5 recargar, F11 pantalla completa, Ctrl+Mayús+I herramientas de desarrollo
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5') win.webContents.reload();
    else if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
    else if (input.key.toLowerCase() === 'i' && input.control && input.shift) win.webContents.toggleDevTools();
    else return;
    e.preventDefault();
  });
  win.on('close', () => {
    try {
      const b = win.getNormalBounds();
      fs.writeFileSync(path.join(app.getPath('userData'), 'ventana.json'), JSON.stringify({ ...b, maximized: win.isMaximized() }));
    } catch {}
  });
  win.once('ready-to-show', () => {
    win.show();
    if (splash && !splash.isDestroyed()) splash.destroy();
    splash = null;
    setTimeout(() => checkUpdate(), 4000);
    setInterval(() => checkUpdate(), 6 * 3600_000);
  });
  win.on('closed', () => (win = null));
  win.loadURL(url);
}

async function boot() {
  showSplash();
  try {
    if (DEV) {
      // modo desarrollo: `npm run app:dev` ya arrancó Vite y el servidor con recarga en caliente
      setSplash('Esperando a Vite y al servidor de desarrollo…');
      if (!(await waitFor('http://127.0.0.1:4716', 90_000))) throw new Error('Vite no respondió en el puerto 4716');
      return createWindow('http://127.0.0.1:4716');
    }
    if (await get(`${API}/api/status`)) {
      // ya hay un servidor de Cadencia en marcha (p. ej. `npm start`): se reutiliza
      if (!buildIsFresh()) await build();
      return createWindow(API);
    }
    if (!buildIsFresh()) await build();
    startServer();
    if (!(await waitFor(`${API}/api/status`, 120_000))) throw new Error(`El servidor no arrancó. Detalles en:\n${logFile}`);
    createWindow(API);
  } catch (e) {
    dialog.showErrorBox('No se pudo abrir Cadencia', e instanceof Error ? e.message : String(e));
    quitting = true;
    stopServer().finally(() => app.quit());
  }
}

/** Pide al servidor que guarde y se apague; si no responde, se termina el proceso. */
function stopServer() {
  return new Promise((resolve) => {
    if (!server) return resolve();
    const p = server;
    const timer = setTimeout(() => {
      try {
        p.kill();
      } catch {}
      resolve();
    }, 4000);
    p.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    const req = http.request(`${API}/api/shutdown`, { method: 'POST', headers: { 'x-cadencia': '1' } });
    req.on('error', () => {});
    req.end();
  });
}

// ---------------- Actualizaciones ----------------
// Cada vez que se abre (y cada 6 horas) mira la última release en GitHub. Si es más nueva, pregunta;
// al aceptar: git pull + npm install y se reinicia (la interfaz se recompila sola al arrancar).

const updFile = () => path.join(app.getPath('userData'), 'actualizacion.json');
const readUpd = () => {
  try {
    return JSON.parse(fs.readFileSync(updFile(), 'utf8'));
  } catch {
    return {};
  }
};

function newer(a, b) {
  const pa = String(a).replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

/** Petición HTTPS sencilla: { status, headers, body } o null si falla. */
function httpsGet(url, method = 'GET', headers = {}) {
  return new Promise((resolve) => {
    const https = require('node:https');
    const req = https.request(url, { method, headers: { 'User-Agent': 'Cadencia-editor', ...headers }, timeout: 10_000 }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.end();
  });
}

/**
 * Última release publicada. La versión sale de la página web (github.com/…/releases/latest redirige a la
 * etiqueta), que no cuenta para el límite de 60 consultas/hora de la API; las notas, de la API si se puede.
 */
async function latestRelease() {
  if (!REPO) return null;
  const head = await httpsGet(`https://github.com/${REPO}/releases/latest`, 'HEAD');
  const loc = head && head.headers.location;
  const m = loc && /\/releases\/tag\/([^/?#]+)/.exec(loc);
  if (!m) return null;
  const tag = decodeURIComponent(m[1]);
  const rel = { tag_name: tag, html_url: `https://github.com/${REPO}/releases/tag/${encodeURIComponent(tag)}`, body: '' };
  const api = await httpsGet(`https://api.github.com/repos/${REPO}/releases/tags/${encodeURIComponent(tag)}`, 'GET', { Accept: 'application/vnd.github+json' });
  if (api && api.status === 200) {
    try {
      rel.body = JSON.parse(api.body).body || '';
    } catch {}
  }
  return rel;
}

function sh(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: ROOT, shell: process.platform === 'win32', windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(out.trim().split('\n').slice(-8).join('\n') || `${cmd} terminó con código ${code}`))));
  });
}

let checking = false;
async function checkUpdate(manual = false) {
  if (DEV || checking || !win) return;
  checking = true;
  try {
    const rel = await latestRelease();
    if (!rel || !rel.tag_name || !newer(rel.tag_name, PKG.version)) return;
    if (!manual && readUpd().skip === rel.tag_name) return;
    const notes = String(rel.body || '').replace(/\r/g, '').trim();
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Actualización de Cadencia',
      message: `Hay una versión nueva de Cadencia: ${rel.tag_name} (tienes la ${PKG.version})`,
      detail: (notes.length > 900 ? notes.slice(0, 900) + '…' : notes) || 'Mejoras y correcciones.',
      buttons: ['Actualizar ahora', 'Más tarde', 'Saltar esta versión'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (response === 2) fs.writeFileSync(updFile(), JSON.stringify({ skip: rel.tag_name }));
    if (response !== 0) return;
    if (!fs.existsSync(path.join(ROOT, '.git'))) {
      // instalado desde un .zip: se abre la página de la release
      shell.openExternal(rel.html_url);
      return;
    }
    showSplash();
    setSplash(`Descargando ${rel.tag_name}…`);
    win.hide();
    try {
      await sh('git', ['pull', '--ff-only']);
      setSplash('Instalando dependencias…');
      await sh('npm', ['install', '--no-audit', '--no-fund']);
      setSplash('Reiniciando…');
      app.relaunch();
      app.quit();
    } catch (e) {
      if (splash && !splash.isDestroyed()) splash.destroy();
      splash = null;
      win.show();
      dialog.showErrorBox(
        'No se pudo actualizar',
        `${e instanceof Error ? e.message : String(e)}\n\nSi cambiaste archivos de Cadencia a mano, guarda esos cambios y actualiza desde una terminal con:\n  git pull\n  npm install`,
      );
    }
  } finally {
    checking = false;
  }
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on('before-quit', (e) => {
  if (quitting || !server) return;
  e.preventDefault();
  quitting = true;
  stopServer().finally(() => app.quit());
});

app.on('window-all-closed', () => app.quit());

app.whenReady().then(boot);
