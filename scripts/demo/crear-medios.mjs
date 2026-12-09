// Genera el material de la demo (para capturas y pruebas) sin usar videos de nadie:
// una narración con la voz del sistema (Windows), fondos animados de FFmpeg y una pista de ritmo.
// Uso: node scripts/demo/crear-medios.mjs <carpeta-de-salida>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve(process.argv[2] ?? 'demo-medios');
fs.mkdirSync(out, { recursive: true });
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const W = 1080;
const H = 1920;
const enc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30'];

// 1) narración (voz de Windows en español; en otros sistemas se usa un tono de prueba)
const voz = path.join(out, 'voz.wav');
const texto =
  'Hoy les enseño cómo edito un video en un par de minutos. Primero quito los silencios, después pongo subtítulos animados y un poco de color. ' +
  'Y si quiero algo más creativo, se lo pido a Claude, y lo hace en el timeline.';
if (process.platform === 'win32') {
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;
    $v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like 'es-*' } | Select-Object -First 1;
    if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }; $s.Rate = 0; $s.SetOutputToWaveFile('${voz.replace(/'/g, "''")}'); $s.Speak('${texto.replace(/'/g, "''")}'); $s.Dispose()`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'inherit' });
} else {
  ff(['-f', 'lavfi', '-i', 'sine=f=220:d=12', voz]);
}

// 2) «presentador»: la onda de la voz sobre un degradado vivo (hace de plano principal con sonido)
ff([
  '-f', 'lavfi', '-i', `gradients=s=${W}x${H}:r=30:d=30:c0=0x2b1b5a:c1=0x6a2a8a:c2=0x0c0b0e:x0=0:y0=0:x1=${W}:y1=${H}:speed=0.015`,
  '-i', voz,
  '-filter_complex',
  `[1:a]aresample=48000,asplit[a1][a2];[a1]volume=6,showwaves=s=${W}x1000:mode=cline:rate=30:colors=0xf2766a|0xb48cf2:scale=sqrt:draw=full,format=rgba[w];[0:v][w]overlay=0:(H-h)/2:shortest=1,noise=alls=5:allf=t[v]`,
  '-map', '[v]', '-map', '[a2]', ...enc, '-c:a', 'aac', '-b:a', '192k', '-shortest', path.join(out, 'presentador.mp4'),
]);

// 3) b-roll abstracto
ff(['-f', 'lavfi', '-i', `gradients=s=${W}x${H}:r=30:d=8:c0=0xff6a3d:c1=0xffb347:c2=0x9a2a8a:c3=0x2b1b5a:type=radial:speed=0.03`, ...enc, path.join(out, 'atardecer.mp4')]);
ff(['-f', 'lavfi', '-i', `mandelbrot=s=540x960:r=30:start_scale=2.5:end_scale=0.08:end_pts=180:inner=convergence,scale=${W}:${H}:flags=bicubic`, '-t', '6', ...enc, path.join(out, 'fractal.mp4')]);
ff(['-f', 'lavfi', '-i', `life=s=180x320:mold=12:r=30:ratio=0.12:death_color=#17151b:life_color=#7fd6a4,scale=${W}:${H}:flags=neighbor`, '-t', '6', ...enc, path.join(out, 'celulas.mp4')]);
ff(['-f', 'lavfi', '-i', `gradients=s=${W}x${H}:r=30:d=8:c0=0x0e7c86:c1=0x1b2a5a:c2=0x7fd6a4:c3=0x0c0b0e:speed=0.02`, ...enc, path.join(out, 'oceano.mp4')]);

// 4) música: ritmo a 120 BPM (bombo, caja suave y acordes) para que se detecten los golpes
const kick = '0.9*sin(2*PI*(50+90*exp(-30*mod(t,0.5)))*mod(t,0.5))*exp(-9*mod(t,0.5))';
const snare = '0.18*(random(0)*2-1)*exp(-22*mod(t-0.5,1))*gte(mod(t,1),0.5)';
const chord = (f) => `0.06*sin(2*PI*${f}*t)*(0.6+0.4*sin(2*PI*0.25*t))`;
const prog = `if(lt(mod(t,8),4),${[220, 277.18, 329.63].map(chord).join('+')},${[196, 246.94, 293.66].map(chord).join('+')})`;
ff(['-f', 'lavfi', '-i', `aevalsrc=exprs='${kick}+${snare}+${prog}':s=48000:d=24`, '-af', 'lowpass=f=9000,volume=0.9', '-c:a', 'aac', '-b:a', '192k', path.join(out, 'ritmo.m4a')]);

console.log('Medios de la demo en', out);
