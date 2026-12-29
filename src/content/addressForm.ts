import { useEffect, useState } from 'react';

/**
 * פנייה להורה בלשון זכר או נקבה (משוב בודקים, 29.12.2026).
 *
 * ההורה בוחר במסך הראשון של ההגדרה, ואפשר לשנות בהגדרות. הבחירה קובעת
 * את כל הטקסטים שפונים להורה (במסכים ובהתראות, גם בצד הנייטיב) ואת קובץ
 * הקול של האזעקה. טקסטים שמיועדים לאיש הקשר לחירום לא תלויים בה.
 *
 * ברירת המחדל היא זכר: כך נכתבו כל הטקסטים עד עכשיו, ובודק ותיק שלא בחר
 * ממשיך לראות בדיוק את מה שראה. בעדכון הוא מקבל שאלה חד-פעמית במסך הבית.
 *
 * הבחירה נשמרת על המשתמש (User.addressForm). כאן יש עותק בזיכרון כדי שכל
 * קוד, גם קוד שבונה התראות ברקע, יוכל לקבל את הנוסח בלי לחכות לדיסק.
 * UserStorage מעדכן את העותק בכל קריאה ושמירה של המשתמש.
 */
export type AddressForm = 'male' | 'female';

export const DEFAULT_ADDRESS_FORM: AddressForm = 'male';

let current: AddressForm = DEFAULT_ADDRESS_FORM;
const listeners = new Set<(form: AddressForm) => void>();

/** ערך תקין תמיד: כל דבר שאינו 'female' נחשב זכר. */
export function normalizeAddressForm(value: unknown): AddressForm {
  return value === 'female' ? 'female' : 'male';
}

export function getAddressForm(): AddressForm {
  return current;
}

export function setAddressFormCache(form: unknown): void {
  const next = normalizeAddressForm(form);
  if (next === current) return;
  current = next;
  listeners.forEach((l) => l(next));
}

/**
 * הנוסח המתאים לפנייה הנוכחית. הצורה הזכרית ראשונה תמיד.
 *
 *   g('לחץ', 'לחצי')
 */
export function g(male: string, female: string, form: AddressForm = current): string {
  return form === 'female' ? female : male;
}

/** למסכים: מרנדר מחדש כשהפנייה משתנה (למשל בבחירה במסך הראשון). */
export function useAddressForm(): AddressForm {
  const [form, setForm] = useState<AddressForm>(current);
  useEffect(() => {
    const l = (f: AddressForm) => setForm(f);
    listeners.add(l);
    // ייתכן שהערך השתנה בין הרינדור הראשון לרישום.
    setForm(current);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return form;
}

/**
 * כל הטקסטים שפונים להורה ומשותפים לכמה מקומות. מרוכזים כאן כדי שיהיה
 * מקום אחד לבדוק שלכל טקסט יש שתי צורות (__tests__/addressForm.test.ts).
 * טקסט שמופיע במסך אחד בלבד נכתב שם עם g().
 */
export const PARENT_TEXTS = {
  /** הכפתור שעוצר הכל. "ראיתי" ולא "כולם יצאו" - ראה CLAUDE.md. */
  ackButton: { male: 'ראיתי, אני מטפל', female: 'ראיתי, אני מטפלת' },
  firstWarningTitle: { male: 'רגע לפני שאתה ממשיך', female: 'רגע לפני שאת ממשיכה' },
  /**
   * נוסח האזעקה. חייב להתאים למה שהקול אומר (assets/voice/README.md).
   * בקשת הבעלים (29.12.2026): קול שמזכיר "אל תשכח את הילדים ברכב".
   * תזכורת ושאלה, ואף פעם לא האשמה כמו "שכחת ילד" - המערכת לא יודעת
   * שיש ילד ברכב.
   */
  alarmQuestion: {
    male: 'אל תשכח את הילדים ברכב! בדקת שכולם יצאו? אם כן, לחץ "ראיתי".',
    female: 'אל תשכחי את הילדים ברכב! בדקת שכולם יצאו? אם כן, לחצי "ראיתי".',
  },
  /** רק כש-AUTO_CALL_SUPPORTED (באייפון אין שיחה אוטומטית - ראה autoCall.ts). */
  ifNotConfirmedWeCall: {
    male: 'אם לא תאשר, נתקשר לאיש הקשר שלך.',
    female: 'אם לא תאשרי, נתקשר לאיש הקשר שלך.',
  },
  tryAgain: { male: 'נסה שוב', female: 'נסי שוב' },
} as const;

export type ParentTextKey = keyof typeof PARENT_TEXTS;

export function t(key: ParentTextKey, form: AddressForm = current): string {
  const entry = PARENT_TEXTS[key];
  return g(entry.male, entry.female, form);
}
