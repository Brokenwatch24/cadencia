"""Máscara de persona por fotograma con MediaPipe Selfie Segmenter.

Uso: python -I segment_worker.py <modelo.tflite> <video> <salida_mascara.mp4> <ancho> <alto> <fps>

Lee el video ya escalado a ancho×alto (FFmpeg lo gira según sus metadatos), segmenta cada
fotograma, afina el borde con un guided filter usando la propia imagen como guía, suaviza en el
tiempo para que no parpadee y escribe la máscara (blanco = persona) como video en escala de grises.
Escribe «p <fotogramas>» por stdout para informar del progreso.
"""
import subprocess
import sys

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python import vision


def main():
    model, src, out, w, h, fps = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), float(sys.argv[6])
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0
    dec = subprocess.Popen(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', src, '-an', '-fps_mode', 'passthrough',
         '-vf', f'scale={w}:{h}:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
        stdout=subprocess.PIPE, creationflags=flags)
    enc = subprocess.Popen(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{w}x{h}',
         '-framerate', f'{fps:.6f}', '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10',
         '-pix_fmt', 'yuv420p', out],
        stdin=subprocess.PIPE, creationflags=flags)

    options = vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=model),
        running_mode=vision.RunningMode.VIDEO,
        output_confidence_masks=True,
        output_category_mask=False,
    )
    size = w * h * 3
    radius = max(4, round(max(w, h) / 64))
    prev = None
    n = 0
    with vision.ImageSegmenter.create_from_options(options) as seg:
        while True:
            buf = dec.stdout.read(size)
            if len(buf) < size:
                break
            rgb = np.frombuffer(buf, np.uint8).reshape(h, w, 3)
            res = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(n * 1000 / fps))
            m = res.confidence_masks[0].numpy_view().astype(np.float32)
            if m.ndim == 3:
                m = m[:, :, 0]
            if m.shape != (h, w):
                m = cv2.resize(m, (w, h), interpolation=cv2.INTER_LINEAR)
            # borde: sigue los contornos reales de la imagen (pelo, hombros)
            guide = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
            m = cv2.ximgproc.guidedFilter(guide, m, radius, 1e-3)
            # menos parpadeo: media móvil, más rápida cuando hay mucho movimiento
            if prev is not None:
                change = float(np.mean(np.abs(m - prev)))
                k = 0.55 if change < 0.02 else 0.85
                m = k * m + (1 - k) * prev
            prev = m
            # curva suave: el fondo queda limpio y la persona sólida
            a = np.clip((m - 0.25) / 0.5, 0, 1)
            a = a * a * (3 - 2 * a)
            enc.stdin.write((a * 255).astype(np.uint8).tobytes())
            n += 1
            if n % 15 == 0:
                print(f'p {n}', flush=True)
    enc.stdin.close()
    if enc.wait() != 0 or dec.wait() != 0:
        sys.exit('FFmpeg falló al leer o escribir la máscara')
    if n == 0:
        sys.exit('No se pudo leer ningún fotograma del video')
    print(f'p {n}', flush=True)


if __name__ == '__main__':
    main()
