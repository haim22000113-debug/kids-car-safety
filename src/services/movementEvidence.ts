import { config } from '../config';
import { GeoPoint } from '../models/TripState';
import { distanceMeters } from './geoUtils';

/**
 * ממתי הרכב נוסע ברצף, בלי שום עצירה - לפי דגימות המיקום.
 *
 * בשביל "שיהוק" של גוגל (יציאה וכניסה באותו רגע, באמצע נסיעה): אם המיקום
 * מראה נסיעה רציפה בדקות האחרונות, אי אפשר היה להחליף רכב, וזו לא יציאה
 * אמיתית. ראה HICCUP_CONTINUOUS_DRIVING_MINUTES ו-VehicleTransitionReceiver.
 *
 * **שמרני בכוונה**: כל ספק נחשב עצירה. זוג דגימות "עוצר" את הרצף אם:
 * המהירות הממוצעת ביניהן נמוכה ממהירות זחילה, אחת מהן מדווחת מהירות נמוכה,
 * הפער ביניהן ארוך מדי (לא יודעים מה קרה), או שאחת מהן לא מדויקת. טעות
 * לכיוון "עצר" רק משאירה אזהרה מלאה - טעות לכיוון "נסע" משתיקה אזעקה.
 *
 * מחזיר את זמן תחילת הרצף, או null אם אין ראיה (אין דגימה עדכנית).
 */
export function movingSince(samples: GeoPoint[], now: number): number | null {
  const sorted = [...samples].sort((a, b) => a.timestamp - b.timestamp);
  const last = sorted[sorted.length - 1];
  const maxGapMs = config.MOVEMENT_MAX_SAMPLE_GAP_SECONDS * 1000;
  if (!last || now - last.timestamp > maxGapMs) return null;

  const slow = (p: GeoPoint) => p.speed != null && p.speed >= 0 && p.speed < config.CRAWL_SPEED_MPS;
  const inaccurate = (p: GeoPoint) => !(p.accuracy <= config.MOVEMENT_MAX_ACCURACY_METERS);

  if (slow(last) || inaccurate(last)) return null;
  let since = last.timestamp;
  for (let i = sorted.length - 1; i > 0; i--) {
    const cur = sorted[i];
    const prev = sorted[i - 1];
    const gap = cur.timestamp - prev.timestamp;
    if (gap <= 0 || gap > maxGapMs) break;
    if (slow(prev) || inaccurate(prev)) break;
    const avg = distanceMeters(prev, cur) / (gap / 1000);
    if (avg < config.CRAWL_SPEED_MPS) break;
    since = prev.timestamp;
  }
  return since;
}
