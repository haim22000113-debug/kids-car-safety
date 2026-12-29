import { getLanguage, Lang } from './language';
import { AddressForm, getAddressForm } from './addressForm';
import { en } from './translations/en';
import { ru } from './translations/ru';
import { ar } from './translations/ar';

export * from './language';
export * from './addressForm';

/**
 * תרגום. המפתח הוא הטקסט העברי עצמו - כך הקוד נשאר קריא (העברית היא שפת המקור),
 * והבדיקה ב-__tests__/i18n.test.ts מוצאת כל t('...') במאגר ומוודאת שיש לו
 * תרגום לאנגלית, רוסית וערבית. מי שמשנה טקסט עברי חייב לעדכן את התרגומים.
 *
 * {name} וכדומה מוחלפים בערכים מ-params. טקסט בלי תרגום מוצג בעברית (באג, לא קריסה).
 *
 * כלל לכל שפה: "בדקת שכל הילדים יצאו?", לעולם לא "שכחת ילד".
 */
const CATALOGS: Record<Exclude<Lang, 'he'>, Record<string, string>> = { en, ru, ar };

export function t(hebrew: string, params?: Record<string, string | number>): string {
  const lang = getLanguage();
  let text = lang === 'he' ? hebrew : CATALOGS[lang][hebrew] ?? hebrew;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

/**
 * תרגום עם פנייה בזכר או בנקבה (משוב בודקים, 29.12.2026).
 *
 * בעברית: הנוסח לפי מה שההורה בחר. בשאר השפות: התרגום של הצורה הזכרית, שהיא
 * המפתח בקטלוגים (באנגלית אין הבדל). בדיקת i18n.test.ts מוצאת גם tg('...')
 * ומוודאת שלצורה הזכרית יש תרגום.
 *
 *   tg('לחץ לתיקון', 'לחצי לתיקון')
 */
export function tg(
  male: string,
  female: string,
  params?: Record<string, string | number>,
  form: AddressForm = getAddressForm()
): string {
  if (getLanguage() === 'he' && form === 'female') {
    let text = female;
    if (params) {
      for (const [name, value] of Object.entries(params)) {
        text = text.split(`{${name}}`).join(String(value));
      }
    }
    return text;
  }
  return t(male, params);
}

/**
 * טקסט שבעברית נאמר אחרת מהמפתח שלו בשאר השפות. משמש לטקסטים שחייבים
 * להתאים לקול העברי של האזהרה ("אל תשכח את הילדים ברכב!", בקשת הבעלים
 * 29.12.2026): בעברית - לפי הפנייה; בשפות אחרות, שבהן אין קול, התרגום של
 * fallbackKey (טקסט עברי קיים עם תרגום), כמו קודם.
 */
export function tgHe(
  maleHe: string,
  femaleHe: string,
  fallbackKey: string,
  params?: Record<string, string | number>,
  form: AddressForm = getAddressForm()
): string {
  if (getLanguage() !== 'he') return t(fallbackKey, params);
  let text = form === 'female' ? femaleHe : maleHe;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

/** למבחנים: כל הקטלוגים. */
export const __catalogs = CATALOGS;
