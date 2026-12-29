// Abre el selector de archivos nativo de Windows desde el servidor local
// (el navegador no entrega rutas reales, y Cadencia trabaja sobre los archivos originales sin copiarlos).
import { execFile } from 'node:child_process';

const SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; WindowState = 'Minimized' }
$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Multiselect = __MULTI__
$d.Title = '__TITLE__'
$d.Filter = '__FILTER__'
if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { $d.FileNames -join [char]10 }
$owner.Dispose()
`;

const MEDIA_FILTER = 'Video, audio e imagen|*.mp4;*.mov;*.mkv;*.m4v;*.webm;*.avi;*.mts;*.mp3;*.wav;*.m4a;*.aac;*.flac;*.ogg;*.png;*.jpg;*.jpeg;*.webp|Todos los archivos|*.*';

export function pickFiles(opts: { filter?: string; title?: string; multi?: boolean } = {}): Promise<string[]> {
  if (process.platform !== 'win32') return Promise.reject(new Error('El selector nativo solo está disponible en Windows; arrastra los archivos.'));
  const quote = (s: string) => s.replace(/'/g, "''");
  const script = SCRIPT.replace('__MULTI__', opts.multi === false ? '$false' : '$true')
    .replace('__TITLE__', quote(opts.title ?? 'Importar a Cadencia'))
    .replace('__FILTER__', quote(opts.filter ?? MEDIA_FILTER));
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-STA', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: false, maxBuffer: 1024 * 1024, encoding: 'utf8' },
      (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
      },
    );
  });
}
