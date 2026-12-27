"""
גרפיקה לחנות Google Play: אייקון 512, באנר 1024x500, וצילומי מסך ממוסגרים עם כיתוב.

צילומי המסך עצמם מגיעים מתצוגת web (ראה CLAUDE.md, "איך רואים מסכים בלי טלפון"),
בגודל 1080x1920, עם EXPO_PUBLIC_STORE_DEMO=1. הרצה:
  python3 scripts/generate-store-graphics.py <תיקיית צילומים גולמיים>
תוצאה: store/graphics/
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_BOLD = os.path.join(ROOT, 'node_modules/@expo-google-fonts/rubik/700Bold/Rubik_700Bold.ttf')
FONT_REG = os.path.join(ROOT, 'node_modules/@expo-google-fonts/rubik/400Regular/Rubik_400Regular.ttf')
OUT = os.path.join(ROOT, 'store', 'graphics')
TOP = (59, 106, 245)
BOTTOM = (31, 67, 196)

SCREENS = [
    ('_.png', 'רגע לפני שיוצאים מהרכב'),
    ('_home.png', 'ההגנה פועלת לבד'),
    ('_warning.png', 'בדקת שכל הילדים יצאו?'),
    ('_history.png', 'הכל נשמר רק בטלפון שלך'),
]


def gradient(w, h):
    g = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(g)
    for y in range(h):
        t = y / (h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3)))
    return g


def rounded(img, r):
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, img.width - 1, img.height - 1], r, fill=255)
    out = Image.new('RGBA', img.size)
    out.paste(img, (0, 0), mask)
    return out


def rtl_text(draw, xy, text, font, fill, anchor):
    draw.text(xy, text, font=font, fill=fill, anchor=anchor, direction='rtl', language='he')


def framed(src, caption, path):
    W, H = 1080, 1920
    canvas = gradient(W, H).convert('RGBA')
    d = ImageDraw.Draw(canvas)
    font = ImageFont.truetype(FONT_BOLD, 64)
    # שורה אחת או שתיים, ממורכז
    words = caption.split(' ')
    lines, cur = [], ''
    for w in words:
        test = (cur + ' ' + w).strip()
        if d.textlength(test, font=font, direction='rtl', language='he') > W - 140 and cur:
            lines.append(cur)
            cur = w
        else:
            cur = test
    lines.append(cur)
    y = 150 if len(lines) == 1 else 110
    for line in lines:
        rtl_text(d, (W // 2, y), line, font, (255, 255, 255), 'mm')
        y += 86
    shot = Image.open(src).convert('RGB')
    sw = 820
    sh = int(shot.height * sw / shot.width)
    shot = rounded(shot.resize((sw, sh), Image.LANCZOS), 48)
    top = 320
    shadow = Image.new('RGBA', (sw + 80, sh + 80), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([40, 50, sw + 40, sh + 40], 48, fill=(10, 20, 60, 110))
    shadow = shadow.filter(ImageFilter.GaussianBlur(24))
    canvas.alpha_composite(shadow, ((W - sw) // 2 - 40, top - 40))
    canvas.alpha_composite(shot, ((W - sw) // 2, top))
    canvas.convert('RGB').save(path)


def feature_graphic(path):
    W, H = 1024, 500
    canvas = gradient(W, H).convert('RGBA')
    # הלוגו כחול כהה, ולכן על הרקע הכחול הוא יושב בתוך ריבוע לבן מעוגל.
    icon = Image.open(os.path.join(ROOT, 'assets', 'icon.png')).convert('RGB').resize((1280, 1280), Image.LANCZOS)
    icon = rounded(icon, 280).resize((320, 320), Image.LANCZOS)
    canvas.alpha_composite(icon, (W - 320 - 60, (H - 320) // 2))
    d = ImageDraw.Draw(canvas)
    d.text((70, 170), 'Little Shield', font=ImageFont.truetype(FONT_BOLD, 76), fill=(255, 255, 255))
    rtl_text(d, (70 + 520, 300), 'רגע לפני שיוצאים מהרכב', ImageFont.truetype(FONT_REG, 46), (230, 236, 255), 'rm')
    canvas.convert('RGB').save(path)


def main():
    raw = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    Image.open(os.path.join(ROOT, 'assets', 'icon.png')).convert('RGB').resize((512, 512), Image.LANCZOS).save(
        os.path.join(OUT, 'icon-512.png'))
    feature_graphic(os.path.join(OUT, 'feature-graphic-1024x500.png'))
    for i, (name, caption) in enumerate(SCREENS, 1):
        framed(os.path.join(raw, name), caption, os.path.join(OUT, f'screenshot-{i}.png'))
    print('ok', OUT)


if __name__ == '__main__':
    main()
