import { t, getLanguage, Lang } from '../i18n';

/**
 * מי יצר את האפליקציה (בקשת הבעלים, 17.12.2026). מוצג מתחת לשורת הגרסה
 * בהגדרות ובראש מסך "רישיונות קוד פתוח". השמות ציבוריים - כל מי שמוריד רואה אותם.
 *
 * האיות באנגלית - של הבעלים ("Haim ben shimon / Aron shushan", 17.12).
 * ברוסית ובערבית - תעתיק שלנו, לאישור הבעלים.
 */
export const CREATORS_BY_LANGUAGE: Record<Lang, string> = {
  he: 'חיים בן שמעון ואהרון שושן',
  en: 'Haim ben Shimon and Aron Shushan',
  ru: 'Хаим бен Шимон и Арон Шушан',
  ar: 'حاييم بن شمعون وآرون شوشان',
};

export const CREDITS_LINE = t('נוצרה על ידי {names}', { names: CREATORS_BY_LANGUAGE[getLanguage()] });

/** השמות באנגלית, בכל שפה (בקשת הבעלים: "גם את השמות באנגלית"). */
export const CREDITS_LINE_EN = `Created by ${CREATORS_BY_LANGUAGE.en}`;

/** שורת הקרדיט באנגלית מוצגת בנוסף, רק כשהשפה אינה אנגלית (אחרת היא כפולה). */
export const SHOW_ENGLISH_CREDITS = getLanguage() !== 'en';
