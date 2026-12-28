/**
 * מה באמת מצב ההגנה, למסך הבית.
 *
 * באג שנמצא בבדיקת קוד (27.12): הכרטיס הירוק "ההגנה האוטומטית פעילה" הופיע
 * ברגע שמעקב המיקום התחיל. הורה שחסם התראות, או שלא אישר זיהוי תנועה (הזיהוי
 * הראשי) או מיקום ברקע, ראה ירוק - וסמך על הגנה שלא עובדת במלואה. ירוק מותר
 * רק כשאין שום דבר חסר. בספק - לא ירוק.
 *
 * פונקציה טהורה, כדי שכל השילובים ייבדקו בלי טלפון.
 */
export type MissingPart = 'notifications' | 'location' | 'background' | 'motion';

export interface ProtectionParts {
  /** אין מנוי פעיל, וההגנה כבויה. */
  locked?: boolean;
  /** ההורה כיבה את ההגנה בהגדרות. */
  turnedOff: boolean;
  notifications: boolean;
  /** מעקב המיקום באמת רץ, לא רק שיש הרשאה. */
  location: boolean;
  background: boolean;
  /** false באייפון ובלי המודול הנייטיב: שם אין זיהוי תנועה, ולא נחשב חסר. */
  motionSupported: boolean;
  /** זיהוי התנועה של גוגל מאושר ורשום. */
  motion: boolean;
}

export interface ProtectionStatus {
  /**
   * on - הכל פועל. partial - משהו עובד, אבל לא הכל. inactive - שום זיהוי לא
   * פועל. off - ההורה כיבה. locked - אין מנוי.
   */
  level: 'on' | 'partial' | 'inactive' | 'off' | 'locked';
  /** מה חסר, מהחשוב לפחות חשוב. */
  missing: MissingPart[];
}

export function getProtectionStatus(parts: ProtectionParts): ProtectionStatus {
  // לפני הכל: בלי מנוי שום דבר אחר לא פועל, וזה מה שההורה צריך לדעת.
  if (parts.locked) return { level: 'locked', missing: [] };
  if (parts.turnedOff) return { level: 'off', missing: [] };

  const missing: MissingPart[] = [];
  if (!parts.notifications) missing.push('notifications');
  if (!parts.location) missing.push('location');
  if (parts.motionSupported && !parts.motion) missing.push('motion');
  // בלי מיקום בכלל אין טעם להזכיר גם "ברקע": מאשרים קודם את הראשון.
  if (parts.location && !parts.background) missing.push('background');

  if (missing.length === 0) return { level: 'on', missing };
  const detects = parts.location || (parts.motionSupported && parts.motion);
  return { level: detects ? 'partial' : 'inactive', missing };
}
