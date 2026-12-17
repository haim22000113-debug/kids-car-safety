import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { GeoPoint } from '../models/TripState';
import { config } from '../config';
import { logEvent, TripEventName } from './eventLog';
import { getItem, setItem } from '../storage/StorageService';
import { StorageKeys } from '../storage/storageKeys';
import { t } from '../i18n';

/**
 * לעלות כשמשנים את הגדרות המעקב שלמטה. מכשירים שכבר מריצים מעקב ימשיכו
 * עם ההגדרות הישנות עד שיעצרו - והגרסה היא מה שגורם לנו לעצור ולהתחיל מחדש.
 */
const LOCATION_OPTIONS_VERSION = '2';

/**
 * עטיפה סביב expo-location (סעיפים 26, 43, 44).
 *
 * כל מה שנוגע במיקום עובר דרך כאן. שאר המערכת מקבלת GeoPoint ולא יודעת
 * דבר על ההבדלים בין iOS ל-Android - וההבדלים האלה משמעותיים, ראה
 * את ההערות על מגבלות בהמשך הקובץ.
 */

export const LOCATION_TASK = 'watchful-mind-location';
export const GEOFENCE_TASK = 'watchful-mind-geofence';

export interface PermissionSnapshot {
  foreground: boolean;
  background: boolean;
  /** true אם צריך לשלוח את ההורה להגדרות המערכת ולא לדיאלוג. */
  needsSettingsForBackground: boolean;
}

// ---------- מאגר הדגימות ----------

let buffer: GeoPoint[] = [];
type SampleListener = (point: GeoPoint, samples: GeoPoint[]) => void;
const listeners = new Set<SampleListener>();

export function pushSample(point: GeoPoint): void {
  buffer = [...buffer, point].slice(-config.LOCATION_BUFFER_SIZE);
  listeners.forEach((l) => l(point, buffer));
}

export function getSamples(): GeoPoint[] {
  return buffer;
}

export function getLastSample(): GeoPoint | undefined {
  return buffer[buffer.length - 1];
}

export function clearSamples(): void {
  buffer = [];
}

export function onSample(listener: SampleListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * האם המעקב תקוע: אין מיקום, או שהאחרון ישן מ-LOCATION_STALE_SECONDS.
 * המעקב מבקש מיקום כל 45 שניות גם כשהטלפון עומד, אז שתיקה ארוכה פירושה
 * שהוא לא באמת רץ - לא שהטלפון לא זז.
 */
export function isLocationStale(lastAt: number | null, now: number): boolean {
  if (!lastAt) return true;
  return now - lastAt > config.LOCATION_STALE_SECONDS * 1000;
}

/** נקרא ממשימת הרקע. שומר רק את השעה. */
export async function recordLocationTime(timestamp: number): Promise<void> {
  await setItem(StorageKeys.LAST_LOCATION_AT, timestamp);
}

/** הזמן האחרון שנרשם על ידי משימת הרקע (בלי הדגימה שבזיכרון). */
export async function getStoredLocationTime(): Promise<number | null> {
  return (await getItem<number>(StorageKeys.LAST_LOCATION_AT)) ?? null;
}

async function getLastLocationAt(): Promise<number | null> {
  const stored = await getItem<number>(StorageKeys.LAST_LOCATION_AT);
  const inMemory = getLastSample()?.timestamp ?? null;
  return Math.max(stored ?? 0, inMemory ?? 0) || null;
}

export function toGeoPoint(location: Location.LocationObject): GeoPoint {
  return {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy: location.coords.accuracy ?? 9999,
    speed: location.coords.speed,
    timestamp: location.timestamp,
  };
}

// ---------- הרשאות ----------

/**
 * בקשת הרשאות הדרגתית (סעיף 6).
 *
 * חשוב לדעת על שתי מגבלות מערכת שאי אפשר לעקוף בקוד:
 *
 * iOS: אי אפשר לקבל "תמיד" בבקשה הראשונה. אפל מציגה רק "בזמן שימוש",
 * ואת הבקשה לשדרוג מותר להציג פעם אחת בלבד. אם ההורה סירב - רק מסע
 * להגדרות יפתור את זה.
 *
 * Android 11+: האפשרות "אפשר תמיד" הוסרה מהדיאלוג לגמרי. חייבים לשלוח
 * את ההורה להגדרות המערכת. זה מה ש-needsSettingsForBackground מסמן.
 */
export async function requestForegroundPermission(): Promise<boolean> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  logEvent(TripEventName.PERMISSION_CHANGED, `foreground: ${status}`);
  return status === 'granted';
}

export async function requestBackgroundPermission(): Promise<boolean> {
  const { status } = await Location.requestBackgroundPermissionsAsync();
  logEvent(TripEventName.PERMISSION_CHANGED, `background: ${status}`);
  return status === 'granted';
}

export async function getPermissions(): Promise<PermissionSnapshot> {
  const fg = await Location.getForegroundPermissionsAsync();
  const bg = await Location.getBackgroundPermissionsAsync();

  const androidNeedsSettings =
    Platform.OS === 'android' &&
    typeof Platform.Version === 'number' &&
    Platform.Version >= 30 &&
    bg.status !== 'granted';

  return {
    foreground: fg.status === 'granted',
    background: bg.status === 'granted',
    needsSettingsForBackground: androidNeedsSettings || (!bg.canAskAgain && bg.status !== 'granted'),
  };
}

// ---------- מעקב ברקע ----------

/**
 * מדליק מעקב מיקום.
 *
 * דיוק Balanced ולא High בכוונה (סעיף 44): High מדליק GPS ברזולוציה
 * מלאה ומרוקן סוללה תוך שעות. Balanced מספיק לחלוטין לזהות את ההבדל
 * בין הליכה לנסיעה ובין עמידה לתנועה.
 *
 * TODO (מגבלת מערכת): באנדרואיד המעקב הזה מחייב שירות חזית עם התראה
 * קבועה, וב-iOS הוא לא שורד סגירה של האפליקציה. לכן הוא לא הסיגנל
 * העיקרי אלא משלים - הזיהוי שעובד אחרי סגירה הוא ה-geofence וחיישני
 * התנועה של אנדרואיד.
 */
export async function startTracking(): Promise<boolean> {
  const permissions = await getPermissions();
  if (!permissions.foreground) return false;

  /**
   * hasStartedLocationUpdatesAsync ולא isTaskRegisteredAsync.
   *
   * הבדיקה הקודמת שאלה אם המשימה *רשומה*, לא אם היא *רצה*. אחרי אתחול
   * טלפון, עדכון אפליקציה או סגירה על ידי המערכת המשימה נשארת רשומה אבל
   * מתה - והאפליקציה חשבה שהכל תקין ולא הפעילה אותה מחדש. מנגנון הגיבוי
   * היה מת בשקט עד התקנה מחדש.
   */
  const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false);
  const version = await getItem<string>(StorageKeys.LOCATION_OPTIONS_VERSION);
  if (running && version === LOCATION_OPTIONS_VERSION) {
    /**
     * "רץ" לא אומר ששולח. בדיקת שטח: אחרי הפעלה מחדש של הטלפון המעקב
     * נשאר רשום, אבל השירות שמחזיק אותו לא עלה (אנדרואיד לא נותן להפעיל
     * אותו מהרקע) - ושום מיקום לא הגיע שעה וחצי, בזמן שהאפליקציה הציגה
     * "פעיל". כאן האפליקציה פתוחה, ולכן מותר להפעיל אותו מחדש.
     */
    const lastAt = await getLastLocationAt();
    if (!isLocationStale(lastAt, Date.now())) return true;
    await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {});
    const minutes = lastAt ? Math.round((Date.now() - lastAt) / 60_000) : null;
    logEvent(
      TripEventName.PERMISSION_CHANGED,
      minutes === null
        ? 'מעקב מיקום הופעל מחדש: לא נרשם מיקום'
        : `מעקב מיקום הופעל מחדש: מיקום אחרון לפני ${minutes} דקות`
    );
  } else if (running) {
    // רץ עם הגדרות ישנות - עוצרים כדי להפעיל עם החדשות.
    await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {});
    logEvent(TripEventName.PERMISSION_CHANGED, 'מעקב מיקום הופעל מחדש עם הגדרות חדשות');
  }

  try {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: config.LOCATION_UPDATE_INTERVAL_SECONDS * 1000,
      // אפס בכוונה: מיקום גם כשעומדים. ראה LOCATION_UPDATE_INTERVAL_SECONDS.
      distanceInterval: 0,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.AutomotiveNavigation,
      showsBackgroundLocationIndicator: false,
      foregroundService: {
        notificationTitle: 'Little Shield',
        notificationBody: t('ההגנה האוטומטית פעילה'),
        notificationColor: '#2F5BEA',
        killServiceOnDestroy: false,
      },
    });
    await setItem(StorageKeys.LOCATION_OPTIONS_VERSION, LOCATION_OPTIONS_VERSION);
    return true;
  } catch (error) {
    logEvent(TripEventName.PERMISSION_CHANGED, `startTracking failed: ${String(error)}`);
    return false;
  }
}

export async function stopTracking(): Promise<void> {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
    if (running) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    // כבר כבוי - לא קריטי.
  }
}

export async function isTracking(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    return false;
  }
}

/** דגימה בודדת לפי דרישה - למסך ה-Debug ולבדיקת מצב. */
export async function getCurrentPoint(): Promise<GeoPoint | null> {
  try {
    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return toGeoPoint(location);
  } catch {
    return null;
  }
}
