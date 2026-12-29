import { useEffect, useState } from 'react';

/**
 * פנייה להורה בלשון זכר או נקבה (משוב בודקים, 29.12.2026).
 *
 * ההורה בוחר במסך הראשון של ההגדרה, ואפשר לשנות בהגדרות. הבחירה משפיעה על
 * העברית בלבד (במסכים, בהתראות ובקול של האזהרה). באנגלית אין הבדל, ובשאר
 * השפות התרגום נשאר כמו שהוא - ראה tg() ב-src/i18n/index.ts.
 *
 * ברירת המחדל היא זכר: כך נכתבו כל הטקסטים עד עכשיו, ובודק ותיק שלא בחר
 * ממשיך לראות בדיוק את מה שראה. בעדכון הוא מקבל שאלה חד-פעמית במסך הבית.
 *
 * הבחירה נשמרת על המשתמש (User.addressForm). כאן יש עותק בזיכרון כדי שכל
 * קוד, גם קוד שבונה התראות ברקע, יקבל את הנוסח בלי לחכות לדיסק.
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

/** למסכים: מרנדר מחדש כשהפנייה משתנה (למשל בבחירה במסך הראשון). */
export function useAddressForm(): AddressForm {
  const [form, setForm] = useState<AddressForm>(current);
  useEffect(() => {
    const l = (f: AddressForm) => setForm(f);
    listeners.add(l);
    setForm(current);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return form;
}
