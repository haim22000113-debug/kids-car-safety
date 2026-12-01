import { removeItem } from './storage/StorageService';
import { StorageKeys } from './storage/storageKeys';
import { sha256Hex } from './utils/sha256';

/**
 * מסך האבחון: רק לבעלים (בקשת הבעלים, 25.11.2026).
 *
 * קודם המסך הוצג לכל מי שהתקין את ה-APK מהברקוד - כולל הבודקים, שהיו רואים
 * יומנים טכניים וכפתורי סימולציה שמפעילים אזהרות אמיתיות. עכשיו הוא מוסתר
 * בכל הבניות, ונפתח רק כך: 7 לחיצות על מספר הגרסה בתחתית ההגדרות, ואז קוד.
 * **קוד בכל כניסה** (בקשת הבעלים, 29.11): הפתיחה נשמרת רק בזיכרון, ונסגרת
 * ביציאה ממסך האבחון. אין שורה קבועה בהגדרות.
 *
 * הקוד עצמו לא נמצא כאן - רק ה-hash שלו. מי שקורא את הקוד לא יודע אותו.
 * הבעלים קיבל את הקוד בצ'אט. להחלפה: מחשבים sha256 של SALT + קוד חדש.
 */
const SALT = 'little-shield-diag-v1:';
const CODE_HASH = '9d1213da748620646ac17563eeaca63ba15f49dbc9408075f83fb3a11a4bf9b1';

/** כמה לחיצות על מספר הגרסה פותחות את חלון הקוד. */
export const DIAGNOSTICS_TAPS = 7;

/**
 * ספרות בלבד, וספרות ערביות/פרסיות (מקלדות מסוימות בסמסונג) הופכות ל-0-9.
 * קודם השדה פשוט מחק כל תו שאינו 0-9, ואז הקוד נשאר קצר מדי.
 */
export function normalizeCode(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c >= 0x30 && c <= 0x39) out += raw[i];
    else if (c >= 0x660 && c <= 0x669) out += String(c - 0x660); // ٠-٩
    else if (c >= 0x6f0 && c <= 0x6f9) out += String(c - 0x6f0); // ۰-۹
    else if (c >= 0xff10 && c <= 0xff19) out += String(c - 0xff10); // ０-９
  }
  return out;
}

export function isDiagnosticsCode(code: string): boolean {
  return sha256Hex(SALT + normalizeCode(code)) === CODE_HASH;
}

/**
 * פתוח רק עד החזרה למסך ההגדרות (שם נקרא lockDiagnostics בכל פעם שהמסך
 * חוזר לפוקוס). לא נשמר לדיסק.
 *
 * קודם הנעילה הייתה ב-cleanup של מסך האבחון עצמו. אם המסך נטען פעמיים (ניווט
 * או רינדור כפול), ה-cleanup של הטעינה הראשונה נעל, והשנייה החזירה להגדרות -
 * הקוד הנכון "לא עבד".
 */
let sessionUnlocked = false;
let unlockedAt = 0;

export async function isDiagnosticsUnlocked(): Promise<boolean> {
  return sessionUnlocked;
}

/** מחזיר true אם הקוד נכון. הפתיחה לכניסה אחת בלבד. */
export async function unlockDiagnostics(code: string): Promise<boolean> {
  if (!isDiagnosticsCode(code)) return false;
  sessionUnlocked = true;
  unlockedAt = Date.now();
  return true;
}

/**
 * נקרא כשמסך ההגדרות חוזר לפוקוס. לא נועל בשניות הראשונות אחרי קוד נכון: אם
 * סגירת חלון הקוד או המעבר למסך האבחון מפעילים פוקוס רגעי על ההגדרות, הנעילה
 * הייתה מחזירה את ההורה להגדרות מיד אחרי קוד נכון.
 */
export const RELOCK_GRACE_MS = 3000;

export async function relockAfterVisit(now: number = Date.now()): Promise<void> {
  if (sessionUnlocked && now - unlockedAt < RELOCK_GRACE_MS) return;
  await lockDiagnostics();
}

export async function lockDiagnostics(): Promise<void> {
  sessionUnlocked = false;
  // גרסאות קודמות שמרו את הפתיחה לדיסק. מוחקים, כדי שלא יישאר מפתח ישן.
  await removeItem(StorageKeys.DIAGNOSTICS_UNLOCKED);
}
