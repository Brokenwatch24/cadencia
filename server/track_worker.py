"""Seguimiento de cara y persona fotograma a fotograma (MediaPipe, local).

Uso: python -I track_worker.py <cara.tflite> <persona.tflite> <video> <salida.json> <ancho> <alto> <fps>

Para cada fotograma guarda el centro y tamaño de la cara, de la cabeza (estimada por la silueta)
y de la silueta de la persona, en coordenadas del cuadro (0..1).
Las caras lejanas (pequeñas) no las ve el detector en el cuadro completo: si no encuentra ninguna,
la busca por zonas solapadas con más resolución, empezando por donde la vio la última vez. Rellena los huecos (cara tapada, de espaldas) con el último valor
conocido y suaviza la trayectoria para que lo que la sigue no tiemble.
Escribe «p <fotogramas>» por stdout para informar del progreso.
"""
import json
import subprocess
import sys

import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python import vision


def smooth(track, fps):
    """Rellena huecos y suaviza con un filtro de media móvil adaptativa (más rápido si se mueve mucho)."""
    n = len(track)
    first = next((t for t in track if t is not None), None)
    if first is None:
        return [None] * n
    out = []
    prev = None
    last = first
    for t in track:
        cur = t if t is not None else last
        last = cur
        if prev is None:
            prev = list(cur)
        else:
            speed = abs(cur[0] - prev[0]) + abs(cur[1] - prev[1])
            k = min(0.9, 0.18 + speed * 12) * (30 / max(1.0, fps)) ** 0.5
            k = max(0.08, min(0.9, k))
            prev = [p + (c - p) * k for p, c in zip(prev, cur)]
        out.append([round(v, 4) for v in prev])
    return out


def tiles(W, H, locked, on):
    """Zonas donde buscar caras pequeñas: alrededor de la última posición conocida y una rejilla 3x3 solapada
    (solo las zonas que tocan la silueta de una persona, si se ve alguna)."""
    side = int(max(W, H) * 0.42)
    side = min(side, W, H)
    out = []
    if locked:
        s = int(min(W, H, max(side * 0.7, locked[2] * W * 6)))
        out.append((int(locked[0] * W - s / 2), int(locked[1] * H - s / 2), s))
    for gy in range(3):
        for gx in range(3):
            x0 = int((W - side) * gx / 2)
            y0 = int((H - side) * gy / 2)
            if on is not None:
                h, w = on.shape
                sub = on[y0 * h // H:(y0 + side) * h // H, x0 * w // W:(x0 + side) * w // W]
                if sub.size and sub.mean() < 0.01:
                    continue
            out.append((x0, y0, side))
    return [(max(0, min(W - s, x)), max(0, min(H - s, y)), s) for x, y, s in out]


def head_of(on, xs, ys, w, h):
    """Cabeza estimada por la silueta: la parte de arriba de la persona."""
    rows = np.where(on.sum(axis=1) > max(2, w * 0.01))[0]
    if len(rows) < 4:
        return None
    top, bottom = rows[0], rows[-1]
    band = on[top:top + max(2, int((bottom - top) * 0.16) + 1)]
    bx = np.where(band)[1]
    if len(bx) < 4:
        return None
    cx = float(bx.mean()) / w
    hw = float(bx.std()) * 3.0 / w
    cy = (top + min(bottom - top, hw * w * 0.65)) / h
    return [cx, cy, max(0.01, hw * 0.8)]


def main():
    face_model, seg_model, src, out, w, h, fps = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]), int(sys.argv[6]), float(sys.argv[7])
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0
    # se decodifica al doble de resolución: el cuadro completo se analiza reducido y las zonas, a tamaño completo
    W, H = w * 2, h * 2
    dec = subprocess.Popen(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', src, '-an', '-fps_mode', 'passthrough',
         '-vf', f'scale={W}:{H}:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
        stdout=subprocess.PIPE, creationflags=flags)
    face_opts = vision.FaceDetectorOptions(base_options=BaseOptions(model_asset_path=face_model), running_mode=vision.RunningMode.VIDEO, min_detection_confidence=0.45)
    tile_opts = vision.FaceDetectorOptions(base_options=BaseOptions(model_asset_path=face_model), running_mode=vision.RunningMode.IMAGE, min_detection_confidence=0.55)
    seg_opts = vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=seg_model), running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True, output_category_mask=False)
    size = W * H * 3
    faces, heads, people = [], [], []
    n = 0
    far = 0
    locked, lost = None, 0
    on_prev = None
    ys, xs = np.mgrid[0:h, 0:w]
    with vision.FaceDetector.create_from_options(face_opts) as fd, vision.FaceDetector.create_from_options(tile_opts) as td, vision.ImageSegmenter.create_from_options(seg_opts) as seg:
        while True:
            buf = dec.stdout.read(size)
            if len(buf) < size:
                break
            full = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
            # reducción 2x promediando (más limpia que saltar píxeles)
            rgb = full.reshape(h, 2, w, 2, 3).mean(axis=(1, 3)).astype(np.uint8)
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
            ts = int(n * 1000 / fps)
            det = fd.detect_for_video(img, ts)
            cands = []
            for d in det.detections:
                b = d.bounding_box
                cands.append(((b.origin_x + b.width / 2) / w, (b.origin_y + b.height / 2) / h, b.width / w))
            near_lock = locked and any(abs(c[0] - locked[0]) + abs(c[1] - locked[1]) < 0.22 for c in cands)
            if not near_lock and (not cands or locked) and (on_prev is not None or locked or n % 6 == 0):
                # cara lejana: búsqueda por zonas a resolución completa
                for x0, y0, s in tiles(W, H, locked, on_prev):
                    crop = np.ascontiguousarray(full[y0:y0 + s, x0:x0 + s])
                    for d in td.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=crop)).detections:
                        b = d.bounding_box
                        c = ((x0 + b.origin_x + b.width / 2) / W, (y0 + b.origin_y + b.height / 2) / H, b.width / W)
                        if not any(abs(c[0] - o[0]) < 0.03 and abs(c[1] - o[1]) < 0.03 for o in cands):
                            cands.append(c)
                            far += 1
                    if locked and any(abs(c[0] - locked[0]) + abs(c[1] - locked[1]) < 0.22 for c in cands):
                        break
            best = None
            if cands:
                # se sigue a la misma persona: la cara más cercana a la anterior; si no hay, la más grande
                near = [c for c in cands if locked and abs(c[0] - locked[0]) + abs(c[1] - locked[1]) < 0.22]
                best = min(near, key=lambda c: abs(c[0] - locked[0]) + abs(c[1] - locked[1])) if near else (max(cands, key=lambda c: c[2]) if not locked or lost > fps * 1.5 else None)
            if best:
                locked, lost = best, 0
            else:
                lost += 1
            faces.append(list(best) if best else None)
            m = seg.segment_for_video(img, ts).confidence_masks[0].numpy_view()
            if m.ndim == 3:
                m = m[:, :, 0]
            on = m > 0.5
            cnt = int(on.sum())
            on_prev = on if cnt > w * h * 0.002 else None
            heads.append(head_of(on, xs, ys, w, h) if cnt > w * h * 0.002 else None)
            if cnt > w * h * 0.01:
                # centro de la silueta y su ancho aproximado (desviación típica horizontal)
                cx = float(xs[on].mean()) / w
                cy = float(ys[on].mean()) / h
                sw = float(xs[on].std()) * 3.4 / w
                people.append([cx, cy, sw])
            else:
                people.append(None)
            n += 1
            if n % 15 == 0:
                print(f'p {n}', flush=True)
    if dec.wait() != 0:
        sys.exit('FFmpeg falló al leer el video')
    if n == 0:
        sys.exit('No se pudo leer ningún fotograma del video')
    with open(out, 'w', encoding='utf-8') as f:
        json.dump({'v': 2, 'fps': fps, 'n': n, 'face': smooth(faces, fps), 'head': smooth(heads, fps), 'person': smooth(people, fps),
                   'faceFound': sum(1 for x in faces if x), 'far': far}, f)
    print(f'p {n}', flush=True)


if __name__ == '__main__':
    main()
