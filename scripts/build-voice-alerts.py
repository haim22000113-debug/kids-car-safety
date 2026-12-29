"""
בונה את קובצי הקול של האזהרות (משוב בודקים, 29.12.2026: קול ששואל אם
הילדים יצאו מהרכב, במקום הסירנה).

קלט: הקלטות קול ממוחשב (לא הקלטה של הבעלים) בתיקייה assets/voice/src/:
    alarm_male.wav       alarm_female.wav
    countdown_male.wav   countdown_female.wav
מה כל אחת אומרת - assets/voice/README.md.

פלט: הקבצים שהאפליקציה מנגנת, בתיקייה assets/:
    alarm_voice_male.wav       alarm_voice_female.wav
    countdown_voice_male.wav   countdown_voice_female.wav
    first_voice_male.wav       first_voice_female.wav

first_voice_* הוא ההתראה הראשונה, מיד ביציאה מהרכב (בקשת הבעלים,
29.12.2026: "גם בראשונה"). אותה הקלטה כמו alarm_*, פעם אחת בלבד, אחרי
צליל רך ולא אחרי הסירנה - היא מתנגנת בעוצמת התראה רגילה. בלי הקלטה:
הצליל הרך בלבד.

כל קובץ: צליל פתיחה קצר (בערך שנייה, מאותה סירנה של warning_alarm.wav),
ואחריו הקול, שוב ושוב עד בערך 12 שניות - אותו אורך כמו הסירנה (CLAUDE.md:
אורך הצליל ירד מ-28 ל-12 שניות אחרי משוב שטח). הקול מוגבר כמעט למקסימום,
כמו הסירנה, כי טלפון בכיס או בתיק צריך להישמע.

למה צליל פתיחה: קול בלבד קל לפספס - הצפצוף מושך תשומת לב, והקול מסביר.

הקלטה חסרה: הקובץ נבנה מהסירנה בלבד (ממלא מקום), כדי שהבנייה לא תיכשל
והאזהרה לעולם לא תהיה שקטה. הסקריפט מדפיס אזהרה על כל קובץ כזה.

הקלט יכול להיות WAV מונו או סטריאו, 16 או 24 ביט, בכל קצב דגימה. הוא
מומר למונו 22,050 הרץ 16 ביט, כמו warning_alarm.wav.

הרצה (מתיקיית הפרויקט): python3 scripts/build-voice-alerts.py
"""
import math
import os
import struct
import sys
import wave

RATE = 22050
TARGET_SECONDS = 12.0
MAX_SECONDS = 13.0          # לא חותכים משפט באמצע; מחזור שלם או כלום
PEAK = 0.97

# צליל הפתיחה: אותם טונים כמו הסירנה (scripts/generate-alarm.py).
TONES = (2900.0, 2200.0)
BEEP = 0.22
GAP = 0.03
FADE = 0.004
DRIVE = 2.5
INTRO_BEEPS = 4             # ארבעה טונים = בערך שנייה

PAUSE_AFTER_INTRO = 0.25
PAUSE_BETWEEN = 0.6

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = os.path.join(ROOT, 'assets', 'voice', 'src')
OUT_DIR = os.path.join(ROOT, 'assets')

KINDS = ('alarm', 'countdown')

# צליל רך לפני הקול בהתראה הראשונה: שני טונים נקיים, בלי רוויה.
CHIME = ((880.0, 0.16), (1320.0, 0.26))
CHIME_PEAK = 0.6
FORMS = ('male', 'female')


def siren(beeps):
    out = []
    norm = math.tanh(DRIVE)
    for i in range(beeps):
        freq = TONES[i % 2]
        n = int(BEEP * RATE)
        for k in range(n):
            x = math.sin(2 * math.pi * freq * k / RATE)
            x = math.tanh(DRIVE * x) / norm
            env = min(1.0, k / (FADE * RATE), (n - k) / (FADE * RATE))
            out.append(x * env * PEAK)
        out.extend([0.0] * int(GAP * RATE))
    return out


def chime():
    out = []
    for freq, length in CHIME:
        n = int(length * RATE)
        for k in range(n):
            env = min(1.0, k / (0.01 * RATE)) * (1.0 - k / n) ** 1.5
            out.append(math.sin(2 * math.pi * freq * k / RATE) * env * CHIME_PEAK)
    return out


def build_first(voice):
    """ההתראה הראשונה: צליל רך ואחריו הקול, פעם אחת."""
    if voice is None:
        return chime() + silence(0.1)
    return chime() + silence(0.2) + voice


def silence(seconds):
    return [0.0] * int(seconds * RATE)


def read_wav(path):
    """מחזיר דגימות מונו בין -1 ל-1, בקצב RATE."""
    with wave.open(path, 'rb') as w:
        channels = w.getnchannels()
        width = w.getsampwidth()
        rate = w.getframerate()
        comptype = w.getcomptype()
        frames = w.readframes(w.getnframes())
    if comptype != 'NONE':
        raise ValueError(f'{path}: רק WAV לא דחוס')

    if width == 2:
        count = len(frames) // 2
        raw = [v / 32768.0 for v in struct.unpack('<%dh' % count, frames)]
    elif width == 3:
        raw = []
        for i in range(0, len(frames) - 2, 3):
            v = frames[i] | (frames[i + 1] << 8) | (frames[i + 2] << 16)
            if v & 0x800000:
                v -= 1 << 24
            raw.append(v / 8388608.0)
    elif width == 1:
        raw = [(b - 128) / 128.0 for b in frames]
    else:
        raise ValueError(f'{path}: {width * 8} ביט לא נתמך (רק 8/16/24)')

    mono = [sum(raw[i:i + channels]) / channels for i in range(0, len(raw) - channels + 1, channels)]

    if rate != RATE:
        # המרת קצב ליניארית. מספיקה לדיבור ברמקול של טלפון.
        ratio = rate / RATE
        n = int(len(mono) / ratio)
        out = []
        for i in range(n):
            pos = i * ratio
            j = int(pos)
            frac = pos - j
            a = mono[j]
            b = mono[j + 1] if j + 1 < len(mono) else a
            out.append(a + (b - a) * frac)
        mono = out
    return mono


def trim_silence(samples, threshold=0.01):
    start = next((i for i, v in enumerate(samples) if abs(v) > threshold), 0)
    end = next((i for i in range(len(samples) - 1, -1, -1) if abs(samples[i]) > threshold), len(samples) - 1)
    return samples[start:end + 1]


def normalize(samples):
    peak = max((abs(v) for v in samples), default=0.0)
    if peak <= 0:
        return samples
    gain = PEAK / peak
    return [v * gain for v in samples]


def build(voice):
    intro = siren(INTRO_BEEPS)
    if voice is None:
        # ממלא מקום: הסירנה בלבד, באורך הרגיל.
        beeps = int(TARGET_SECONDS / (BEEP + GAP))
        return siren(beeps)[: int(TARGET_SECONDS * RATE)]

    cycle = voice + silence(PAUSE_BETWEEN)
    out = intro + silence(PAUSE_AFTER_INTRO) + cycle
    while (len(out) + len(cycle)) / RATE <= MAX_SECONDS and len(out) / RATE < TARGET_SECONDS:
        out += cycle
    # משפט ארוך שלא נכנס פעם שנייה: משלימים בסירנה עד האורך הרגיל, כדי שהאזעקה
    # לא תהיה קצרה מדי (ובאייפון, צליל ההתראה הוא כל מה שנשמע).
    if len(out) / RATE < TARGET_SECONDS:
        missing = TARGET_SECONDS - len(out) / RATE
        out += siren(int(missing / (BEEP + GAP)) + 1)[: int(missing * RATE)]
    return out


def write_wav(path, samples):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1.0, min(1.0, s)) * 32767)) for s in samples))


def main():
    placeholders = []
    for kind in KINDS:
        for form in FORMS:
            src = os.path.join(SRC_DIR, f'{kind}_{form}.wav')
            voice = None
            if os.path.exists(src):
                voice = normalize(trim_silence(read_wav(src)))
                if len(voice) / RATE > 9.0:
                    print(f'שגיאה: {src} ארוך מ-9 שניות. המשפט צריך להיות קצר.', file=sys.stderr)
                    sys.exit(1)
            else:
                placeholders.append(f'{kind}_{form}.wav')
            out = build(voice)
            dest = os.path.join(OUT_DIR, f'{kind}_voice_{form}.wav')
            write_wav(dest, out)
            label = 'ממלא מקום (סירנה)' if voice is None else 'קול'
            print(f'wrote {os.path.relpath(dest, ROOT)}  {len(out) / RATE:.1f} sec  [{label}]')
    # ההתראה הראשונה: אותה הקלטה של האזעקה, פעם אחת.
    for form in FORMS:
        src = os.path.join(SRC_DIR, f'alarm_{form}.wav')
        voice = normalize(trim_silence(read_wav(src))) if os.path.exists(src) else None
        out = build_first(voice)
        dest = os.path.join(OUT_DIR, f'first_voice_{form}.wav')
        write_wav(dest, out)
        label = 'ממלא מקום (צליל רך)' if voice is None else 'קול'
        print(f'wrote {os.path.relpath(dest, ROOT)}  {len(out) / RATE:.1f} sec  [{label}]')

    if placeholders:
        print('\nאזהרה: חסרות הקלטות, נבנה ממלא מקום מהסירנה עבור:', ', '.join(placeholders))
        print('שימו את ההקלטות ב-assets/voice/src/ והריצו שוב. פרטים: assets/voice/README.md')


if __name__ == '__main__':
    main()
