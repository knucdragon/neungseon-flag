# 앱 아이콘: 능선 위 깃발 (적응형 전경 + 예전 방식 아이콘)
import math, os
from PIL import Image, ImageDraw, ImageFilter
RES = '/home/claude/okp/android/app/src/main/res'
S = 1024

def scene(size, full):
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if full:
        # 예전 방식: 둥근 사각 배경
        bg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        g = ImageDraw.Draw(bg)
        g.rounded_rectangle([40, 40, S - 40, S - 40], radius=200, fill=(31, 36, 27, 255))
        im = Image.alpha_composite(im, bg); d = ImageDraw.Draw(im)
    # 하늘 빛 (노을)
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([250, 330, 780, 760], fill=(233, 160, 70, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    im = Image.alpha_composite(im, glow); d = ImageDraw.Draw(im)
    # 능선 두 겹
    def ridge(y0, amp, col, ph):
        pts = [(0, S)]
        for x in range(0, S + 1, 8):
            y = y0 - amp * math.exp(-((x - 560) / 260) ** 2) - 30 * math.sin(x / 90 + ph)
            pts.append((x, y))
        pts.append((S, S))
        d.polygon(pts, fill=col)
    ridge(760, 120, (74, 92, 52, 255), 0.4)
    ridge(860, 60, (48, 60, 36, 255), 1.7)
    # 깃대
    px, top, bot = 500, 250, 690
    d.rectangle([px - 9, top, px + 9, bot], fill=(64, 48, 34, 255))
    d.ellipse([px - 16, top - 22, px + 16, top + 10], fill=(233, 185, 73, 255))
    # 펄럭이는 깃발
    pts_top, pts_bot = [], []
    for i in range(0, 41):
        t = i / 40
        x = px + 9 + t * 300
        w = math.sin(t * 5.2 + 0.4) * 22 * t
        pts_top.append((x, top + 18 + w))
        pts_bot.append((x, top + 200 + w - t * 30))
    d.polygon(pts_top + pts_bot[::-1], fill=(215, 74, 50, 255))
    # 깃발 무늬: 불새 날개 (밝은 띠)
    band = []
    for i in range(0, 41):
        t = i / 40
        x = px + 9 + t * 300
        w = math.sin(t * 5.2 + 0.4) * 22 * t
        band.append((x, top + 95 + w - t * 12))
    band2 = [(x, y + 34) for x, y in band]
    d.polygon(band + band2[::-1], fill=(246, 200, 92, 255))
    if full:
        mask = Image.new('L', (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle([40, 40, S - 40, S - 40], radius=200, fill=255)
        out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        out.paste(im, (0, 0), mask)
        im = out
    return im

for name, full, sizes in [('ic_launcher_fg', False, {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}),
                          ('ic_launcher', True, {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192})]:
    big = scene(S, full)
    if not full:
        # 적응형 전경: 가운데 66/108 안에 들어가도록 축소
        canvas = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        k = 0.74
        sm = big.resize((int(S * k), int(S * k)), Image.LANCZOS)
        canvas.paste(sm, ((S - sm.width) // 2, (S - sm.height) // 2), sm)
        big = canvas
    for dpi, px in sizes.items():
        os.makedirs(f'{RES}/mipmap-{dpi}', exist_ok=True)
        big.resize((px, px), Image.LANCZOS).save(f'{RES}/mipmap-{dpi}/{name}.png')
big = scene(S, True); big.resize((256, 256), Image.LANCZOS).save('/home/claude/okp/test/icon_preview.png')
print('ok')
