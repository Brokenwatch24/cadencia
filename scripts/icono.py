"""Genera el icono de Cadencia (build/icon.png y build/icon.ico): barras de ritmo coral y violeta."""
from pathlib import Path
from PIL import Image, ImageDraw

S = 1024
out = Path(__file__).resolve().parent.parent / 'build'
out.mkdir(exist_ok=True)

img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
# fondo: cuadrado redondeado con un degradado vertical sutil
bg = Image.new('RGBA', (S, S))
d = ImageDraw.Draw(bg)
for y in range(S):
    t = y / S
    d.line([(0, y), (S, y)], fill=(int(0x23 + (0x0c - 0x23) * t), int(0x1f + (0x0b - 0x1f) * t), int(0x2a + (0x0e - 0x2a) * t), 255))
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([40, 40, S - 40, S - 40], radius=220, fill=255)
img.paste(bg, (0, 0), mask)

coral = (0xf2, 0x76, 0x6a)
violet = (0xb4, 0x8c, 0xf2)
heights = [0.26, 0.5, 0.72, 0.44, 0.62, 0.3]
n = len(heights)
bw = 78
gap = 44
total = n * bw + (n - 1) * gap
x0 = (S - total) // 2
cy = S // 2
d = ImageDraw.Draw(img)
for i, h in enumerate(heights):
    hh = int(h * S * 0.78)
    x = x0 + i * (bw + gap)
    t = i / (n - 1)
    col = tuple(int(coral[k] + (violet[k] - coral[k]) * t) for k in range(3)) + (255,)
    d.rounded_rectangle([x, cy - hh // 2, x + bw, cy + hh // 2], radius=bw // 2, fill=col)

img.save(out / 'icon.png')
img.resize((256, 256), Image.LANCZOS).save(out / 'icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print('ok', out)
