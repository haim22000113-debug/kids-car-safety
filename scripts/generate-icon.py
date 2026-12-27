"""
מייצר את כל אייקוני האפליקציה מהלוגו שהבעלים בחר (27.12.2026, "לוגו 8"):
טלפון, פעמון ומגן עם וי, על רקע לבן. קובץ המקור: store/graphics/logo-source.png.

הרצה:  python3 scripts/generate-icon.py
יוצר: assets/icon.png ו-assets/splash-icon.png (1024, רקע לבן),
assets/adaptive-icon.png (אנדרואיד; הלוגו קטן יותר כדי שלא ייחתך בעיגול, והרקע
ב-app.json הוא לבן), store/graphics/icon-512.png (לחנות), ו-
assets/notification-icon.png (צללית לבנה של מגן עם וי לשורת ההתראות. אנדרואיד מציג
שם רק צורה בצבע אחד, והלוגו המלא היה הופך לכתם).
"""
import math
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO = os.path.join(ROOT, 'store', 'graphics', 'logo-source.png')

PRIMARY = (47, 91, 234)        # #2F5BEA
SS = 4                         # supersampling להחלקת קצוות
SIZE = 1024


def quad(p0, p1, p2, n=40):
    return [
        (
            (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
            (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1],
        )
        for t in (i / n for i in range(n + 1))
    ]


def shield(cx, top, w, h):
    l, r = cx - w / 2, cx + w / 2
    shoulder = top + h * 0.14
    side_end = top + h * 0.52
    pts = []
    pts += quad((l, shoulder), (cx, top - h * 0.04), (r, shoulder))
    pts += [(r, side_end)]
    pts += quad((r, side_end), (r - w * 0.02, top + h * 0.86), (cx, top + h))
    pts += quad((cx, top + h), (l + w * 0.02, top + h * 0.86), (l, side_end))
    return pts


def draw_mark(img, scale, offset_y=0):
    """המגן והוי, ממורכזים. scale = חלק מרוחב התמונה שהמגן תופס."""
    d = ImageDraw.Draw(img)
    W = img.width
    w = W * scale
    h = w * 1.18
    cx = W / 2
    top = (W - h) / 2 + offset_y * W
    d.polygon(shield(cx, top, w, h), fill=(255, 255, 255, 255))
    # וי
    stroke = w * 0.115
    a = (cx - w * 0.22, top + h * 0.50)
    b = (cx - w * 0.05, top + h * 0.66)
    c = (cx + w * 0.25, top + h * 0.34)
    d.line([a, b, c], fill=PRIMARY + (255,), width=int(stroke), joint='curve')
    for p in (a, c):
        rr = stroke / 2
        d.ellipse([p[0] - rr, p[1] - rr, p[0] + rr, p[1] + rr], fill=PRIMARY + (255,))


def place_logo(height=None, circle=None):
    """הלוגו על ריבוע לבן. height = חלק מגובה התמונה; circle = קוטר העיגול שהלוגו חייב להיכנס בו."""
    logo = Image.open(LOGO).convert('RGB')
    w, h = logo.size
    if height is not None:
        k = SIZE * height / h
        center = (w / 2, h / 2)
    else:
        center, radius = enclosing_circle(logo)
        k = SIZE * circle / 2 / radius
    img = Image.new('RGB', (SIZE, SIZE), (255, 255, 255))
    logo = logo.resize((round(w * k), round(h * k)), Image.LANCZOS)
    img.paste(logo, (round(SIZE / 2 - center[0] * k), round(SIZE / 2 - center[1] * k)))
    return img


def enclosing_circle(logo):
    """העיגול הקטן ביותר (בקירוב) סביב כל מה שאינו לבן."""
    mask = logo.convert('L').point(lambda v: 255 if v < 238 else 0)
    px = mask.load()
    pts = []
    for y in range(mask.height):
        row = [x for x in range(mask.width) if px[x, y]]
        if row:
            pts += [(row[0], y), (row[-1], y)]
    cx, cy = mask.width / 2, mask.height / 2
    for i in range(1, 3000):
        fx, fy = max(pts, key=lambda p: math.hypot(p[0] - cx, p[1] - cy))
        cx += (fx - cx) / (i + 1)
        cy += (fy - cy) / (i + 1)
    return (cx, cy), max(math.hypot(x - cx, y - cy) for x, y in pts)


def main():
    icon = place_logo(height=0.80)
    icon.save(os.path.join(ROOT, 'assets', 'icon.png'))
    icon.save(os.path.join(ROOT, 'assets', 'splash-icon.png'))
    icon.resize((512, 512), Image.LANCZOS).save(os.path.join(ROOT, 'store', 'graphics', 'icon-512.png'))

    # אנדרואיד חותך לעיגול/צורה; רק עיגול של 61% מהרוחב (66 מתוך 108) מובטח שייראה.
    place_logo(circle=0.61).save(os.path.join(ROOT, 'assets', 'adaptive-icon.png'))

    # אייקון התראה: מגן לבן עם וי שקוף (אנדרואיד משתמש רק בשקיפות).
    n = 256 * SS
    note = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    draw_mark(note, 0.66)
    px = note.load()
    for y in range(n):
        for x in range(n):
            r, g, b, a = px[x, y]
            if a and (r, g, b) != (255, 255, 255):
                px[x, y] = (0, 0, 0, 0)
    note.resize((256, 256), Image.LANCZOS).save(os.path.join(ROOT, 'assets', 'notification-icon.png'))


if __name__ == '__main__':
    main()
