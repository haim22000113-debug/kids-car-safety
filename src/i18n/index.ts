import { getLanguage, Lang } from './language';
import { en } from './translations/en';
import { ru } from './translations/ru';
import { ar } from './translations/ar';

export * from './language';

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

/** למבחנים: כל הקטלוגים. */
export const __catalogs = CATALOGS;
