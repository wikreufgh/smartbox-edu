"""SmartBox EDU web: app icons and the link preview picture. Run: python tools/make_icons.py (needs Pillow)."""
import os
from PIL import Image, ImageDraw, ImageFont

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(SITE, 'img')
os.makedirs(IMG, exist_ok=True)
FB = r'C:\Windows\Fonts\segoeuib.ttf'
FR = r'C:\Windows\Fonts\segoeui.ttf'


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def gradient(w, h, c1, c2):
    g = Image.new('RGB', (w, h), c1)
    d = ImageDraw.Draw(g)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3)))
    return g


def icon(size, maskable=False):
    s = size * 4                                     # draw big, scale down: smooth edges
    bg = gradient(s, s, (47, 129, 247), (22, 163, 140))
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    mask = Image.new('L', (s, s), 0)
    r = 0 if maskable else int(s * 0.22)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)
    k = 0.62 if maskable else 0.78                   # maskable icons keep the drawing inside the safe circle
    # a little building with a door and a gate arm under the letters
    cx, base = s / 2, s * (0.5 + k * 0.33)
    bw, bh = s * k * 0.62, s * k * 0.17
    d.rectangle([cx - bw / 2, base - bh, cx + bw / 2, base], fill=(255, 255, 255, 235))
    d.rectangle([cx - bw * 0.08, base - bh * 0.78, cx + bw * 0.08, base], fill=(22, 120, 110, 255))
    d.line([(cx - bw / 2 - s * k * 0.16, base - bh * 0.2), (cx - bw / 2, base - bh * 0.2)], fill=(255, 211, 107, 255), width=max(2, int(s * 0.025)))
    f = font(FB, int(s * k * 0.46))
    d.text((cx, s * (0.5 - k * 0.12)), 'SB', font=f, fill=(255, 255, 255, 255), anchor='mm')
    return img.resize((size, size), Image.LANCZOS)


for n in (192, 512):
    icon(n).save(os.path.join(IMG, 'icon-%d.png' % n))
icon(512, maskable=True).save(os.path.join(IMG, 'icon-maskable-512.png'))
icon(180).convert('RGB').save(os.path.join(IMG, 'apple-touch-icon.png'))
icon(64).save(os.path.join(IMG, 'favicon-64.png'))

# link preview (Telegram, VK, WhatsApp...): 1200x630
W, H = 1200, 630
og = gradient(W, H, (14, 20, 29), (20, 34, 52))
d = ImageDraw.Draw(og)
og.paste(icon(200), (80, 80), icon(200))
d.text((310, 100), 'SmartBox EDU', font=font(FB, 78), fill=(255, 255, 255))
d.text((312, 200), 'Виртуальная лаборатория и учебный стенд', font=font(FR, 40), fill=(199, 209, 222))
d.text((312, 250), 'по безопасности систем доступа', font=font(FR, 40), fill=(199, 209, 222))
items = ['Пропуска RFID/NFC: клон карты', 'Шлагбаум 433 МГц: перехват и повтор', 'Сервер и веб-панель: слабые настройки', 'Атака → исправление → автопроверка']
for i, t in enumerate(items):
    y = 350 + i * 56
    d.ellipse([90, y + 12, 110, y + 32], fill=(47, 129, 247))
    d.text((128, y), t, font=font(FR, 36), fill=(230, 237, 246))
d.text((W - 60, H - 40), '3D-стенд в браузере · без установки', font=font(FR, 26), fill=(111, 168, 255), anchor='rs')
og.save(os.path.join(IMG, 'og.png'), optimize=True)
print('icons written to', IMG)
