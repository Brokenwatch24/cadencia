// Fuentes instaladas en el PC (Windows): se usan por su nombre, tanto en la vista previa (Chrome)
// como en la exportación (Chrome Headless de Remotion corre en el mismo equipo).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const pexec = promisify(execFile);
let cache: Promise<string[]> | null = null;

export function systemFonts(): Promise<string[]> {
  cache ??= load().catch(() => {
    cache = null;
    return [];
  });
  return cache;
}

async function load(): Promise<string[]> {
  if (process.platform !== 'win32') return [];
  const script = `Add-Type -AssemblyName System.Drawing; [Console]::OutputEncoding=[Text.Encoding]::UTF8; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }`;
  const { stdout } = await pexec('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
    encoding: 'utf8',
  });
  return [...new Set(stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}
