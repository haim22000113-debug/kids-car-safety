import type { AddressForm } from './addressForm';

/**
 * קבצי הקול של האזהרות (משוב בודקים, 29.12.2026: קול ששואל אם הילדים
 * יצאו מהרכב, במקום הסירנה).
 *
 * הקבצים נבנים מראש ב-scripts/build-voice-alerts.py: צליל פתיחה קצר ואחריו
 * הקול, שוב ושוב עד 12 שניות. לא הקראה בזמן אמת בטלפון - היא דורשת
 * שהאפליקציה תרוץ, ובדיוק כשהאזהרה חשובה האפליקציה בדרך כלל סגורה והטלפון
 * נעול. קובץ מוכן הוא חלק מההתראה עצמה, ומתנגן גם אז.
 *
 * שמות הקבצים הם גם שמות המשאבים באנדרואיד (res/raw), ולכן אותיות קטנות,
 * ספרות וקו תחתון בלבד. הקוד הנייטיב (EscalationScheduler, CountdownActivity)
 * משתמש באותם שמות, ונופל לסירנה (warning_alarm) אם קובץ חסר.
 */
export const VOICE_ALERT_FILES = {
  /**
   * ההתראה הראשונה, מיד ביציאה מהרכב (בקשת הבעלים, 29.12.2026: "גם
   * בראשונה"). אותו משפט כמו האזעקה, פעם אחת, אחרי צליל רך - ובעוצמת
   * התראה רגילה, לא בעוצמת אזעקה.
   */
  first: { male: 'first_voice_male.wav', female: 'first_voice_female.wav' },
  alarm: { male: 'alarm_voice_male.wav', female: 'alarm_voice_female.wav' },
  countdown: { male: 'countdown_voice_male.wav', female: 'countdown_voice_female.wav' },
} as const;

/** הסירנה הישנה. נשארת באפליקציה כגיבוי: האזהרה אף פעם לא שקטה. */
export const FALLBACK_ALARM_FILE = 'warning_alarm.wav';

export function alarmSoundFile(form: AddressForm): string {
  return VOICE_ALERT_FILES.alarm[form];
}

export function firstWarningSoundFile(form: AddressForm): string {
  return VOICE_ALERT_FILES.first[form];
}

/** כל הקבצים שחייבים להיות רשומים ב-app.json (expo-notifications → sounds). */
export function allAlertSoundFiles(): string[] {
  return [
    FALLBACK_ALARM_FILE,
    ...Object.values(VOICE_ALERT_FILES).flatMap((byForm) => Object.values(byForm)),
  ];
}
