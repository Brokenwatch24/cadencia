// Capturas de pantalla REALES de Cadencia para el README (docs/capturas/*.png).
// Genera material de demo propio (nada de videos de nadie), monta un proyecto por la API en un
// espacio de trabajo aparte y fotografía la interfaz con Electron.
//
// Uso:  npm run capturas            (añade -- --claude para incluir una petición real a Claude,
//                                    o -- --solo=estilos para rehacer solo algunas)
const { app, BrowserWindow } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4797;
const API = `http://127.0.0.1:${PORT}`;
const HOME = path.join(os.tmpdir(), 'cadencia-demo');
const MEDIA = path.join(HOME, 'medios');
// --idioma=en|es|zh: idioma de la interfaz (por defecto inglés); --salida=carpeta para guardarlas en otro sitio
const LANG = process.argv.find((a) => a.startsWith('--idioma='))?.slice(9) || 'en';
const OUT = path.resolve(process.argv.find((a) => a.startsWith('--salida='))?.slice(9) || path.join(ROOT, 'docs', 'capturas'));
const CLAUDE = process.argv.includes('--claude');
// --solo=estilos rehace solo las capturas cuyo nombre empieza así
const ONLY = process.argv.find((a) => a.startsWith('--solo='))?.slice(7);
const W = 1600;
const H = 1000;

const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', CADENCIA_HOME: HOME, CADENCIA_PORT: String(PORT) };
const nodeRun = (args, opts = {}) => spawnSync(process.execPath, args, { cwd: ROOT, env, stdio: 'inherit', ...opts });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await sleep(300);
  }
  throw new Error('El servidor no arrancó');
}

app.whenReady().then(async () => {
  let server;
  try {
    fs.mkdirSync(OUT, { recursive: true });
    if (!fs.existsSync(path.join(MEDIA, 'presentador.mp4'))) {
      console.log('Creando medios de demo…');
      nodeRun([path.join(ROOT, 'scripts', 'demo', 'crear-medios.mjs'), MEDIA]);
    }
    console.log('Compilando la interfaz…');
    nodeRun([path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'warn']);
    server = spawn(process.execPath, ['--import', 'tsx', path.join(ROOT, 'server', 'index.ts')], { cwd: ROOT, env, stdio: 'inherit' });
    await waitFor(`${API}/api/status`, 120_000);
    console.log('Montando el proyecto de demo…');
    const r = nodeRun(['--import', 'tsx', path.join(ROOT, 'scripts', 'demo', 'proyecto.ts'), MEDIA, String(PORT), ...(CLAUDE ? ['--claude'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
    const { id } = JSON.parse(String(r.stdout).trim().split('\n').pop());

    const win = new BrowserWindow({ width: W, height: H, show: false, useContentSize: true, backgroundColor: '#0c0b0e', webPreferences: { offscreen: true } });
    win.webContents.setFrameRate(30);
    const js = (code) => win.webContents.executeJavaScript(code);
    const shot = async (name, wait = 1500) => {
      await sleep(wait);
      if (ONLY && !name.startsWith(ONLY)) return;
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(OUT, name), img.toPNG());
      console.log('  ✓', name);
    };
    /** cambia el estado del editor (pestaña, selección, cabezal) como lo haría un clic */
    const state = (s, frame) =>
      js(`(() => { const c = window.__cadencia; c.useEditor.setState(${JSON.stringify(s)}); ${frame !== undefined ? `c.seek(${frame});` : ''} })()`);
    const clipId = (where) => js(`(() => { const p = window.__cadencia.useEditor.getState().project; ${where} })()`);

    await win.loadURL(`${API}/#/`);
    await js(`localStorage.setItem('cadencia.lang', ${JSON.stringify(LANG)})`);
    win.webContents.reload();
    await new Promise((r) => win.webContents.once('did-finish-load', r));
    await shot('inicio.png', 2500);

    await win.loadURL(`${API}/#/p/${id}`);
    await sleep(4000);
    const main = await clipId(`return p.clips.find(c => c.kind === 'video' && p.media.find(m => m.id === c.mediaId)?.name.startsWith('presentador'))?.id`);
    const ramp = await clipId(`return p.clips.find(c => c.ramp)?.id`);
    const sticker = await clipId(`return p.clips.find(c => c.kind === 'text' && c.text?.content === '🔥')?.id`);

    await state({ leftTab: 'media', selection: [] }, 40);
    await shot('editor.png', 2500);
    await state({ leftTab: 'transcript', selection: [] }, 140);
    await shot('texto.png');
    await state({ leftTab: 'color', selection: [main] }, 60);
    await shot('color.png');
    await state({ leftTab: 'motion', selection: ramp ? [ramp] : [] }, 240);
    await shot('movimiento.png');
    await state({ leftTab: 'text', selection: sticker ? [sticker] : [] }, 345);
    await shot('titulos.png');
    await state({ leftTab: 'effects', selection: [main] }, 60);
    await shot('efectos.png');
    await state({ leftTab: 'styles', selection: [] }, 100);
    await shot('estilos.png', 3500);
    await state({ leftTab: 'audio', selection: [] }, 100);
    await shot('audio.png');
    console.log(`Capturas en ${OUT}`);
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    if (server) {
      try {
        await fetch(`${API}/api/shutdown`, { method: 'POST', headers: { 'x-cadencia': '1' } });
      } catch {}
      await sleep(500);
      server.kill();
    }
    app.quit();
  }
});
