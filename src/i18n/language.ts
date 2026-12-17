import { I18nManager, Platform } from 'react-native';
import * as vehicleDetection from '../../modules/vehicle-detection';

/**
 * שפת האפליקציה (בקשת הבעלים 17.12): עברית, אנגלית, רוסית, ערבית.
 *
 * השפה נקבעת פעם אחת, כשהמודול נטען, ולא משתנה בזמן ריצה: החלפת שפה טוענת את
 * האפליקציה מחדש (changeLanguage). כך כל טקסט - גם קבוע ברמת קובץ - יוצא בשפה
 * הנכונה, וריאקט מקבל את הכיוון (ימין/שמאל) הנכון, שאותו הוא קורא רק בעלייה.
 *
 * באנדרואיד השפה נשמרת בצד הנייטיב (AppLanguage.kt), כי ההתראות והאזעקה
 * נשלחות משם כשה-JavaScript לא רץ. ב-web (צילומי מסך) - localStorage.
 */
export type Lang = 'he' | 'en' | 'ru' | 'ar';

export const LANGUAGES: { code: Lang; name: string; rtl: boolean }[] = [
  { code: 'he', name: 'עברית', rtl: true },
  { code: 'en', name: 'English', rtl: false },
  { code: 'ru', name: 'Русский', rtl: false },
  { code: 'ar', name: 'العربية', rtl: true },
];

const WEB_KEY = 'appLanguage';

function isLang(value: unknown): value is Lang {
  return value === 'he' || value === 'en' || value === 'ru' || value === 'ar';
}

function readWeb(): string | null {
  if (Platform.OS !== 'web') return null;
  try {
    return globalThis.localStorage?.getItem(WEB_KEY) ?? null;
  } catch {
    return null;
  }
}

/** קריאה בטוחה למודול: בבדיקות הוא לפעמים מוחלף באובייקט ריק. */
function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function readStored(): Lang | null {
  const native = safe(() => vehicleDetection.getAppLanguage(), null);
  if (isLang(native)) return native;
  const web = readWeb();
  return isLang(web) ? web : null;
}

let current: Lang = readStored() ?? 'he';

export function getLanguage(): Lang {
  return current;
}

export function isRTLLanguage(lang: Lang = current): boolean {
  return lang === 'he' || lang === 'ar';
}

/**
 * האם ההורה כבר בחר שפה. null כשאי אפשר לדעת (אייפון בלי מודול) - אז לא
 * מציגים את מסך הבחירה, והשפה נשארת עברית.
 */
export function isLanguageChosen(): boolean | null {
  const native = safe(() => vehicleDetection.isAppLanguageChosen(), null);
  if (native != null) return native;
  if (Platform.OS === 'web') return isLang(readWeb());
  return null;
}

/**
 * מוודא שהכיוון של ריאקט מתאים לשפה. באנדרואיד הצד הנייטיב כבר עשה את זה לפני
 * העלייה; כאן זה גיבוי (ובאייפון - הדרך היחידה), ונכנס לתוקף בעלייה הבאה.
 */
export function ensureDirection(): void {
  const rtl = isRTLLanguage();
  if (I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
  }
}

/**
 * שומר שפה וטוען את האפליקציה מחדש. מחזיר false אם לא היה צורך לטעון מחדש
 * (אותה שפה, כבר בכיוון הנכון) - ואז המסך פשוט ממשיך.
 */
export function changeLanguage(lang: Lang): boolean {
  safe(() => vehicleDetection.setAppLanguage(lang), false);
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(WEB_KEY, lang);
    } catch {
      // אין אחסון - השפה תחזור לברירת המחדל בטעינה הבאה.
    }
  }
  const sameAsNow = lang === current && I18nManager.isRTL === isRTLLanguage(lang);
  current = lang;
  ensureDirection();
  if (sameAsNow) return false;

  if (Platform.OS === 'web') {
    globalThis.location?.reload();
    return true;
  }
  return safe(() => vehicleDetection.restartApp(), false);
}

/** לבדיקות בלבד. */
export function __setLanguageForTests(lang: Lang): void {
  current = lang;
}
