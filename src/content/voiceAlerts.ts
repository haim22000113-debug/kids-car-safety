import type { AddressForm } from '../i18n/addressForm';
import { getAddressForm, getLanguage, tgHe } from '../i18n';

/**
 * קובצי הקול של האזהרות (משוב בודקים ובקשת הבעלים, 29.12.2026): קול שאומר
 * "אל תשכח את הילדים ברכב! בדקת שכולם יצאו?" במקום הסירנה, בלשון זכר או נקבה.
 *
 * הקבצים נבנים מראש ב-scripts/build-voice-alerts.py: צליל פתיחה ואחריו הקול.
 * לא הקראה בזמן אמת בטלפון - היא דורשת שהאפליקציה תרוץ, ובדיוק כשהאזהרה
 * חשובה האפליקציה בדרך כלל סגורה והטלפון נעול. קובץ מוכן מתנגן גם אז.
 *
 * הקול בעברית בלבד. בשפה אחרת - הסירנה והצליל הרגיל, כמו קודם.
 *
 * שמות הקבצים הם גם שמות המשאבים באנדרואיד (res/raw), ולכן אותיות קטנות,
 * ספרות וקו תחתון בלבד. הקוד הנייטיב (VoiceAlerts.kt) משתמש באותם שמות,
 * ונופל לסירנה (warning_alarm) אם קובץ חסר.
 */
export const VOICE_ALERT_FILES = {
  /** ההתראה הראשונה, מיד ביציאה מהרכב: פעם אחת, בעוצמת התראה רגילה. */
  first: { male: 'first_voice_male.wav', female: 'first_voice_female.wav' },
  /** האזעקה אחרי דקה: בלולאה, בעוצמת אזעקה. */
  alarm: { male: 'alarm_voice_male.wav', female: 'alarm_voice_female.wav' },
  /** מסך הספירה לפני השיחה. */
  countdown: { male: 'countdown_voice_male.wav', female: 'countdown_voice_female.wav' },
} as const;

/** הסירנה. נשארת באפליקציה כגיבוי ולשפות אחרות. */
export const FALLBACK_ALARM_FILE = 'warning_alarm.wav';

/** האם להשמיע קול (עברית) או את הצלילים הרגילים. */
export function voiceEnabled(): boolean {
  return getLanguage() === 'he';
}

export function alarmSoundFile(form: AddressForm = getAddressForm()): string {
  return voiceEnabled() ? VOICE_ALERT_FILES.alarm[form] : FALLBACK_ALARM_FILE;
}

export function firstWarningSoundFile(form: AddressForm = getAddressForm()): string | null {
  return voiceEnabled() ? VOICE_ALERT_FILES.first[form] : null;
}

/** כל הקבצים שחייבים להיות רשומים ב-app.json (expo-notifications → sounds). */
export function allAlertSoundFiles(): string[] {
  return [
    FALLBACK_ALARM_FILE,
    ...Object.values(VOICE_ALERT_FILES).flatMap((byForm) => Object.values(byForm)),
  ];
}

/**
 * מה שהקול אומר, בעברית ובפנייה הנכונה. בשפות אחרות - השאלה הרגילה
 * ("בדקת שכל הילדים יצאו מהרכב?") בתרגום. תזכורת ואחריה שאלה, לא האשמה.
 * אותו נוסח כמו "voice_reminder" ב-NativeTexts.kt.
 */
export function voiceReminderText(form: AddressForm = getAddressForm()): string {
  return tgHe(
    'אל תשכח את הילדים ברכב! בדקת שכולם יצאו? אם כן, לחץ "ראיתי".',
    'אל תשכחי את הילדים ברכב! בדקת שכולם יצאו? אם כן, לחצי "ראיתי".',
    'בדקת שכל הילדים יצאו מהרכב?',
    undefined,
    form
  );
}
