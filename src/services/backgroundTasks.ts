import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import {
  LOCATION_TASK,
  GEOFENCE_TASK,
  pushSample,
  toGeoPoint,
  getSamples,
  recordLocationTime,
  getStoredLocationTime,
} from './locationService';
import * as tripStateService from './tripStateService';
import * as protectionService from './protectionService';
import { logEvent, TripEventName } from './eventLog';
import { movingSince } from './movementEvidence';
import * as vehicleDetection from '../../modules/vehicle-detection';
import { config } from '../config';

/**
 * רישום משימות הרקע (סעיף 26).
 *
 * חייב לרוץ בטעינת המודול, לפני שריאקט מתחיל לרנדר. אם הרישום קורה
 * בתוך קומפוננטה, המערכת עלולה להעיר את האפליקציה לאירוע רקע לפני
 * שהקומפוננטה נטענה - והמשימה לא תהיה מוגדרת. לכן הקובץ הזה מיובא
 * ב-_layout בשורת import בלבד, בלי שימוש.
 */

TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    logEvent(TripEventName.PERMISSION_CHANGED, `location task error: ${error.message}`);
    return;
  }

  const payload = data as { locations?: Location.LocationObject[] } | undefined;
  const locations = payload?.locations ?? [];

  /**
   * קודם רושמים שהגיע מיקום, ורק אחר כך מעבדים. בדיקת שטח 9.12: "מיקום אחרון
   * לפני 160 דקות" - ולא היה אפשר לדעת אם המיקום לא הגיע, או שהגיע והעיבוד
   * נכשל לפני שנרשם. עכשיו הזמן נרשם תמיד, וחזרה אחרי שתיקה ארוכה נרשמת ביומן.
   */
  if (locations.length > 0) {
    const previous = await getStoredLocationTime().catch(() => null);
    const latest = locations[locations.length - 1].timestamp;
    await recordLocationTime(latest).catch(() => {});
    if (previous && latest - previous > config.LOCATION_STALE_SECONDS * 1000) {
      logEvent(
        TripEventName.PERMISSION_CHANGED,
        // מספר הדגימות מבדיל בין "לא נמדד מיקום" (1) לבין "נמדד אבל נמסר באיחור, בבת אחת" (הרבה).
        `מיקום חזר להגיע אחרי ${Math.round((latest - previous) / 60_000)} דקות (${locations.length} דגימות)`
      );
    }
  }

  try {
    await protectionService.ensureEngineReady();

    /**
     * בודקים כאן אם המודול הנייטיב רשם יציאה מרכב, ולא רק בפתיחת האפליקציה.
     *
     * זו החוליה שסוגרת את הפער הכי מסוכן במערכת. המודול הנייטיב מזהה יציאה
     * מרכב ושולח את האזהרה הראשונה בעצמו — אבל את שרשרת ההסלמה מתזמן
     * ה-JavaScript, והוא לא רץ באותו רגע. עד עכשיו האירוע נקרא רק כשההורה
     * פתח את האפליקציה; הורה שראה את ההתראה הראשונה והתעלם ממנה לא היה
     * מקבל אף אזהרה נוספת לעולם.
     *
     * משימת המיקום רצה כל עוד ההגנה דלוקה, גם כשהאפליקציה סגורה, ולכן היא
     * המקום הנכון לאסוף את האירוע ולהתחיל את ההסלמה.
     */
    await protectionService.consumePendingVehicleEvent();

    for (const location of locations) {
      const point = toGeoPoint(location);
      pushSample(point);
      await tripStateService.onLocation(point, getSamples());
    }
    if (locations.length > 0) {
      // בשביל זיהוי "שיהוק" של גוגל בצד הנייטיב. ראה movementEvidence.ts.
      const now = Date.now();
      vehicleDetection.setMovementEvidence(
        movingSince(getSamples(), now) ?? 0,
        now,
        config.HICCUP_CONTINUOUS_DRIVING_MINUTES * 60_000
      );
    }

    // מקדם מעברים שתלויים רק בזמן שעבר. בהקשר רקע אין טיימר שירוץ.
    await tripStateService.tick();

    // המנוי נגמר בזמן שהאפליקציה סגורה. בסוף, ורק כשאין נסיעה או אזהרה.
    await protectionService.applySubscriptionLock();
  } catch (taskError) {
    // תקלה בריצה אחת לא עוצרת את הבאות - ונרשמת, כדי שנראה אותה ביומן.
    logLocationTaskFailure(taskError);
  }
});

/** לא יותר מרישום אחד בעשר דקות: המשימה רצה כל 45 שניות. */
let lastTaskFailureLoggedAt = 0;
function logLocationTaskFailure(taskError: unknown): void {
  const now = Date.now();
  if (now - lastTaskFailureLoggedAt < 10 * 60_000) return;
  lastTaskFailureLoggedAt = now;
  logEvent(TripEventName.PERMISSION_CHANGED, `עיבוד מיקום נכשל: ${String(taskError)}`);
}

TaskManager.defineTask(GEOFENCE_TASK, async ({ data, error }) => {
  await protectionService.ensureEngineReady();

  if (error) {
    logEvent(TripEventName.GEOFENCE_REMOVED, `geofence task error: ${error.message}`);
    return;
  }

  const payload = data as
    | { eventType: Location.GeofencingEventType; region: Location.LocationRegion }
    | undefined;
  if (!payload) return;

  if (payload.eventType === Location.GeofencingEventType.Exit) {
    logEvent(TripEventName.USER_LEFT_GEOFENCE, 'התקבל מהמערכת');

    // ה-geofence מספר לנו שההורה יצא, אבל לא איפה הוא עכשיו.
    // מבקשים דגימה טרייה כדי שמכונת המצבים תוכל להחליט על בסיס מיקום אמיתי.
    try {
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const point = toGeoPoint(current);
      pushSample(point);
      await tripStateService.onLocation(point, getSamples());
    } catch {
      // אין מיקום זמין - עדיין מתקדמים, כי עצם היציאה מהאזור היא הסיגנל.
      await tripStateService.tick();
    }
  }
});
