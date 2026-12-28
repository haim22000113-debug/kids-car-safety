import { router } from 'expo-router';
import { AutoTripSnapshot, TripState } from '../models/TripState';
import { ChildrenNotWithMeState, Trip, isAutoProtectionEnabled, isSamePhone } from '../models';
import { TripStorage, TripStateStorage, UserStorage } from '../storage';
import { config } from '../config';
import * as tripStateService from './tripStateService';
import * as locationService from './locationService';
import * as vehicleDetection from '../../modules/vehicle-detection';
import {
  scheduleWarningLadder,
  cancelWarningLadder,
  cancelReminders,
} from '../notifications/notificationService';
import { logEvent, TripEventName, loadPersistedEvents } from './eventLog';
import { recordWarningShown } from './warningFeedback';
import * as subscription from './subscription';

/**
 * מדליק ומכבה את ההגנה האוטומטית, ומחבר את מכונת המצבים לעולם האמיתי:
 * התראות, ניווט, ושמירת נסיעות להיסטוריה.
 *
 * הכל כאן עמיד לכישלון בכוונה: אם ההרשאות חסרות או שהמודול הנייטיב לא
 * קיים, הפונקציות פשוט מחזירות false. אף פעם לא מקריסים את האפליקציה
 * בגלל שההגנה האוטומטית לא זמינה - המצב הידני חייב להמשיך לעבוד.
 */

let started = false;

/** כמה זמן מהזיהוי ועד השיחה לאיש הקשר. */
const CALL_DEADLINE_MS =
  (config.FIRST_WARNING_DELAY_SECONDS +
    config.SECOND_WARNING_DELAY_SECONDS +
    config.ESCALATION_DELAY_SECONDS +
    config.CALL_COUNTDOWN_SECONDS) *
  1000;

/** כמה זמן מהזיהוי ועד האזעקה. אותו חישוב כמו בשרשרת ב-notificationService. */
const URGENT_ALARM_DELAY_MS =
  (config.FIRST_WARNING_DELAY_SECONDS + config.SECOND_WARNING_DELAY_SECONDS) * 1000;

function endOfToday(): number {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/**
 * מסנכרן לצד הנייטיב את מה שהוא צריך כדי לפעול לבד: איש הקשר, הזמנים,
 * ומצב "הילדים לא איתי".
 *
 * הצד הנייטיב לא יכול לקרוא את הנתונים של ה-JavaScript (הם ב-AsyncStorage),
 * ולכן כל שינוי רלוונטי צריך לעבור לשם במפורש. נקרא בעליית האפליקציה,
 * בהדלקת ההגנה, בשמירת איש קשר ובשינוי "הילדים לא איתי".
 */
export async function syncNativeConfig(): Promise<void> {
  const user = await UserStorage.getUser();
  if (!user) return;

  vehicleDetection.configureEscalation(
    user.emergencyContact?.name ?? '',
    user.emergencyContact?.phone ?? '',
    CALL_DEADLINE_MS,
    config.CALL_COUNTDOWN_SECONDS * 1000,
    URGENT_ALARM_DELAY_MS,
    config.ACK_COVERS_TRIP_MINUTES * 60_000
  );
  // רק לצד הראשון: בלי איש קשר ראשון אין שיחה, ואותו מספר פעמיים לא עוזר.
  const second = user.secondContact;
  const useSecond =
    !!second && !!user.emergencyContact?.phone && !isSamePhone(second.phone, user.emergencyContact.phone);
  vehicleDetection.setSecondContact(useSecond ? second.name : '', useSecond ? second.phone : '');
  vehicleDetection.setLowBatteryPercent(config.LOW_BATTERY_WARNING_PERCENT);

  let notWithMe = user.settings.childrenNotWithMe;

  /**
   * "להיום" מאתמול כבר לא בתוקף.
   *
   * באג שנמצא בבדיקת קוד: הפונקציה הזו רצה בעליית האפליקציה לפני מסך
   * הבית, שהוא זה שמכבה את ההגדרה ביום חדש. היא חישבה "עד סוף היום"
   * מהיום החדש - והשתיקה את הצד הנייטיב לכל היום שאחרי.
   */
  if (isNotWithMeExpired(notWithMe)) {
    const updated = await UserStorage.updateUser({
      settings: { ...user.settings, childrenNotWithMe: { active: false, scope: null } },
    });
    notWithMe = updated?.settings.childrenNotWithMe ?? { active: false, scope: null };
  }

  // אם הצד הנייטיב כבר ניצל את הדילוג החד-פעמי ("רק לנסיעה הזו"),
  // מכבים את ההגדרה גם אצל ההורה - אחרת היא הייתה נשארת דלוקה לנצח.
  if (vehicleDetection.consumeSuppressionUsed() && notWithMe.active && notWithMe.scope === 'trip') {
    const updated = await UserStorage.updateUser({
      settings: { ...user.settings, childrenNotWithMe: { active: false, scope: null } },
    });
    notWithMe = updated?.settings.childrenNotWithMe ?? notWithMe;
  }

  vehicleDetection.setSuppression(
    notWithMe.active && notWithMe.scope === 'day' ? endOfToday() : 0,
    notWithMe.active && notWithMe.scope === 'trip'
  );
}

/**
 * האם ההורה לחץ "ראיתי" (בכל מקום, גם בהתראה נייטיב) מאז הרגע הנתון.
 * בלי רגע ידוע - לא, ומתריעים. בספק עדיף אזהרה מיותרת משתיקה.
 */
export function acknowledgedSince(at: number | undefined): boolean {
  if (!at) return false;
  const ackAt = vehicleDetection.getLastAckAt();
  return ackAt > 0 && ackAt >= at && ackAt <= Date.now();
}

/**
 * האם אזהרה שמקורה במיקום בלבד צריכה לחכות לאישור מגוגל.
 *
 * כן רק כשזיהוי התנועה של גוגל באמת פעיל, ועוד לא דיווח מאז העצירה על
 * התחלת הליכה (WALK). יציאה מרכב מגוגל מגיעה ממילא כקלט נפרד ומתריעה מיד.
 * באייפון, או כשזיהוי התנועה כבוי - לא מחכים: שם המיקום הוא כל מה שיש.
 */
function motionTickContext(): { awaitMotionConfirmation: boolean } {
  if (!vehicleDetection.isSupported() || !vehicleDetection.isTracking()) {
    return { awaitMotionConfirmation: false };
  }
  const stoppedAt = tripStateService.getSnapshot().stopLocation?.stoppedAt;
  if (!stoppedAt) return { awaitMotionConfirmation: false };
  const walked = vehicleDetection.getHistory().some((e) => e.type === 'WALK' && e.at >= stoppedAt);
  return { awaitMotionConfirmation: !walked };
}

/**
 * "הילדים לא איתי - היום" שהופעל ביום אחר.
 *
 * בלי תאריך הפעלה - נחשב כפג תוקף: בספק עדיף אזהרה משתיקה.
 */
export function isNotWithMeExpired(state: ChildrenNotWithMeState, now: number = Date.now()): boolean {
  if (!state.active || state.scope !== 'day') return false;
  if (!state.setAt) return true;
  return new Date(state.setAt).toDateString() !== new Date(now).toDateString();
}

async function clearNotWithMe(): Promise<void> {
  const user = await UserStorage.getUser();
  if (!user) return;
  await UserStorage.updateUser({
    settings: { ...user.settings, childrenNotWithMe: { active: false, scope: null } },
  });
  // שהצד הנייטיב לא ימשיך להשתיק אחרי שההגדרה נכבתה.
  await syncNativeConfig();
}

/**
 * האם להשתיק עכשיו את האזהרה, כי ההורה אמר "הילדים לא איתי".
 *
 * באג שנמצא בבדיקת קוד: עד עכשיו נבדק רק אם ההגדרה דלוקה. "להיום" כבתה
 * רק כשההורה פתח את מסך הבית ביום חדש, ו"לנסיעה הבאה" כבתה רק בנסיעה
 * ידנית או דרך הצד הנייטיב (שלא קיים באייפון). כל עוד לא - המזהה לפי
 * מיקום, שבאייפון הוא היחיד, השתיק כל נסיעה, גם עם הילדים.
 *
 * עכשיו: "להיום" בתוקף רק באותו יום, ו"לנסיעה הבאה" נצרכת כאן בפעם
 * הראשונה שהיא משתיקה משהו.
 */
async function isSuppressed(): Promise<boolean> {
  const user = await UserStorage.getUser();
  const notWithMe = user?.settings.childrenNotWithMe;
  if (!notWithMe?.active) return false;

  if (notWithMe.scope === 'day') {
    if (!isNotWithMeExpired(notWithMe)) return true;
    await clearNotWithMe();
    logEvent(TripEventName.WARNING_SENT, '"הילדים לא איתי - היום" פג תוקף, מתריעים');
    return false;
  }

  if (notWithMe.scope === 'trip') {
    /**
     * הצד הנייטיב כבר ניצל את הדילוג על יציאה קודמת? אז הדילוג נגמר, וזו
     * כנראה נסיעה אחרת - מתריעים. בספק (אולי זו אותה נסיעה, שזוהתה שוב
     * לפי מיקום) עדיפה אזהרה מיותרת על פני שתיקה בנסיעה עם ילדים.
     */
    if (vehicleDetection.consumeSuppressionUsed()) {
      await clearNotWithMe();
      return false;
    }
    await clearNotWithMe();
    return true;
  }

  return true;
}

function toTrip(snapshot: AutoTripSnapshot): Trip {
  const startedAt = snapshot.tripStartedAt ?? snapshot.stateSince;
  return {
    id: `trip_${startedAt}_${Math.random().toString(36).slice(2, 8)}`,
    startTime: new Date(startedAt).toISOString(),
    endTime: snapshot.stopLocation
      ? new Date(snapshot.stopLocation.stoppedAt).toISOString()
      : new Date().toISOString(),
    confirmedAt: snapshot.confirmedSafeAt
      ? new Date(snapshot.confirmedSafeAt).toISOString()
      : undefined,
    status: 'CONFIRMED',
    childrenIds: [],
    // סעיף 34: מתעדים אם הופעלה אזהרה, כדי שההורה יראה את זה בהיסטוריה.
    remindersSent: snapshot.secondWarningAt ? 2 : snapshot.firstWarningAt ? 1 : 0,
    skippedSafetyCheck: false,
  };
}

/**
 * האזהרה הנוכחית הגיעה מיציאה שהצד הנייטיב כבר הציג עליה התראה.
 *
 * בדיקה של הקוד: כשמשימת המיקום קראה את היציאה תוך כמה שניות, ה-JS שלח
 * את ההתראה העדינה בפעם השנייה, עם אותו טקסט. מאופס מיד אחרי השימוש.
 */
let warningFromNativeExit = false;

/**
 * סגירת אירוע מושתק ("הילדים לא איתי") בלי לגעת בצד הנייטיב.
 *
 * השתקה ב-JS לעולם לא מבטלת אזעקה או שיחה שהצד הנייטיב כבר תזמן: לנייטיב
 * יש השתקה משלו, ואם הוא בכל זאת התריע - ייתכן שזו נסיעה אחרת, עם ילדים.
 */
let keepNativeChain = false;

const handlers: tripStateService.Handlers = {
  onFirstWarning: async () => {
    // ההורה אמר שהילדים לא איתו - אין על מה להתריע ובטח שלא להתקשר.
    if (await isSuppressed()) {
      logEvent(TripEventName.WARNING_SENT, 'דולג: הילדים לא איתי');
      /**
       * סוגרים את האירוע, לא רק מדלגים על ההתראה.
       *
       * באג שנמצא בבדיקת קוד: המכונה נשארה במצב אזהרה, עברה אחרי 3 דקות
       * להסלמה (ופתחה להורה מסך אזהרה), ונשארה שם עד 6 שעות - ובזמן הזה
       * התעלמה מכל נסיעה חדשה, גם כזו שהילדים כן בה.
       *
       * reset ולא confirmSafe: לא נרשמת נסיעה "עם אזהרה" בהיסטוריה.
       * keepNativeChain: האיפוס לא מבטל שום דבר בצד הנייטיב. ראה שם.
       */
      keepNativeChain = true;
      try {
        await tripStateService.reset();
      } finally {
        keepNativeChain = false;
      }
      return;
    }

    /**
     * ההורה כבר לחץ "ראיתי" על הנסיעה הזו, בהתראה של הצד הנייטיב.
     *
     * בדיקת שטח: "ההתראות מגיעות גם אחרי שאני לוחץ ראיתי". הלחיצה נרשמה
     * בנייטיב, אבל המזהה לפי מיקום ב-JS לא ידע עליה: כמה דקות אחר כך הוא
     * זיהה את אותה עצירה ושלח התראה משלו. הצד הנייטיב כבר דילג על האזעקה
     * והשיחה (ESC_SKIP_ACKED); כאן סוגרים גם את ההתראה של ה-JS.
     * רק אם האישור היה אחרי תחילת הנסיעה הזו: נסיעה חדשה תמיד מתריעה.
     */
    if (acknowledgedSince(tripStateService.getSnapshot().tripStartedAt)) {
      logEvent(TripEventName.WARNING_SENT, 'דולג: כבר אושר "ראיתי" על הנסיעה הזו');
      await tripStateService.confirmSafe();
      return;
    }

    // הזמן האמיתי שבו האירוע התחיל, ולא עכשיו: כשהזיהוי הגיע מהצד
    // הנייטיב, ה-JavaScript מגיע אליו לפעמים באיחור.
    const startedAt = tripStateService.getSnapshot().firstWarningAt ?? Date.now();
    // בשביל השאלה "האזהרה הייתה נכונה?" במסך הבית.
    await recordWarningShown(startedAt);

    // מתזמנים את כל שרשרת ההתראות עכשיו, לא שלב-שלב: זו הדרך היחידה
    // שבה האזעקה תגיע גם אם האפליקציה כבר לא רצה.
    // כשהצד הנייטיב קיים, את האזעקה הוא מתזמן (scheduleEscalation למטה),
    // כי הוא לא תלוי בכך שה-JavaScript יתעורר. כאן רק ההתראה העדינה.
    const nativeHandles = vehicleDetection.handlesUrgentAlarm();
    const fromNative = warningFromNativeExit;
    warningFromNativeExit = false;
    // כשהצד הנייטיב גם הציג את ההתראה העדינה וגם מתזמן את האזעקה, לשרשרת
    // של ה-JS לא נשאר מה לשלוח.
    const ids =
      nativeHandles && fromNative
        ? []
        : await scheduleWarningLadder(startedAt, { includeUrgent: !nativeHandles });
    await TripStateStorage.saveWarningIds(ids);

    // השיחה לאיש הקשר מתוזמנת בצד הנייטיב. אם המקלט הנייטיב כבר תזמן
    // אותה לאותו אירוע - זה לא מאפס אותה.
    await syncNativeConfig();
    vehicleDetection.scheduleEscalation(startedAt + CALL_DEADLINE_MS);

    // אם האפליקציה פתוחה - מקפיצים את ההורה ישר למסך האזהרה.
    try {
      router.push('/warning');
    } catch {
      // האפליקציה ברקע. ההתראה תביא אותו לכאן כשילחץ עליה.
    }
  },
  onSecondWarning: async () => {
    // ההתראה עצמה כבר מתוזמנת במערכת ההפעלה מאז האזהרה הראשונה.
    // כאן רק מתעדים שהזמן עבר בלי תגובה, כדי שזה יופיע ביומן ובמסך הבדיקה.
    logEvent(TripEventName.NO_RESPONSE, 'עברה דקה בלי אישור');
  },
  onEscalation: async () => {
    logEvent(TripEventName.ESCALATION_STARTED);
    try {
      router.push('/warning');
    } catch {
      // כנ"ל.
    }
  },
  onCancelWarnings: async () => {
    const ids = await TripStateStorage.loadWarningIds();
    await cancelWarningLadder(ids);
    await TripStateStorage.clearWarningIds();
    // ובעיקר: מבטלים את השיחה לאיש הקשר. לא כשסוגרים אירוע מושתק.
    if (!keepNativeChain) vehicleDetection.cancelEscalation();
  },
  onPersistTrip: async (snapshot) => {
    await TripStorage.saveTrip(toTrip(snapshot));
  },
};

/**
 * המנוי נגמר (והצד הנייטיב כבר הזהיר את ההורה כמה ימים): מכבים גם את החלק של
 * ה-JavaScript - מעקב המיקום ומכונת המצבים. ראה SubscriptionRules.kt.
 *
 * באמצע נסיעה או אזהרה לא נוגעים בכלום: האזהרה הזו עוד תגיע, והכיבוי יקרה
 * בפעם הבאה. לא נוגעים גם בבחירה של ההורה ("הגנה אוטומטית" דלוקה) - כשהמנוי
 * חוזר, ההגנה חוזרת.
 */
export async function applySubscriptionLock(): Promise<boolean> {
  if (!vehicleDetection.getSubscription().locked || subscription.isTripInProgress()) return false;
  tripStateService.stopEngine();
  await locationService.stopTracking();
  started = false;
  return true;
}

async function isBlockedBySubscription(): Promise<boolean> {
  // פתיחה ראשונה אחרי ההתקנה: עוד לא יודעים. שואלים לפני שמדליקים, אחרת הורה
  // חדש היה מקבל הגנה שנכבית לו אחרי שבוע במקום לראות את מסך המנוי.
  if (vehicleDetection.getSubscription().status === 'UNKNOWN') await subscription.refresh();
  if (!vehicleDetection.getSubscription().locked) return false;
  await applySubscriptionLock();
  return true;
}

/**
 * מדליק את ההגנה. מחזיר תיאור של מה באמת הופעל, כדי שמסך הבית
 * יוכל להציג להורה מצב אמיתי ולא הבטחה.
 */
export async function startProtection(): Promise<{
  location: boolean;
  motion: boolean;
}> {
  if (await isBlockedBySubscription()) return { location: false, motion: false };

  tripStateService.setHandlers(handlers);
  tripStateService.setTickContext(motionTickContext);
  tripStateService.startEngine();
  started = true;

  const location = await locationService.startTracking();
  const motion = await vehicleDetection.startTracking();
  await syncNativeConfig();

  logEvent(TripEventName.PERMISSION_CHANGED, `הגנה: מיקום=${location}, תנועה=${motion}`);
  return { location, motion };
}

export async function stopProtection(): Promise<void> {
  tripStateService.stopEngine();
  await locationService.stopTracking();
  await vehicleDetection.stopTracking();

  // מכבים גם אירוע שכבר רץ. הורה שכיבה את ההגנה ואז קיבל אזהרה
  // מאירוע ישן לא היה מבין למה, ובצדק.
  await tripStateService.reset();

  started = false;
}

/**
 * ההורה לחץ "סיים נסיעה" במצב הידני.
 *
 * מכאן והלאה הזרימה הידנית היא זו ששואלת אותו על הילדים ומתזכרת אותו.
 * מאפסים את המנגנון האוטומטי כדי שלא ירוץ במקביל על אותה עצירה: בלי זה
 * ההורה היה מקבל שתי שרשראות התראות על אותו אירוע, וזו בדיוק הדרך ללמד
 * אותו להתעלם מהן.
 */
export async function handOffToManualCheck(): Promise<void> {
  await tripStateService.reset();
}

/**
 * ההורה אישר במסך הבדיקה של הנסיעה הידנית שהילדים יצאו.
 *
 * באג שנמצא: האישור הידני לא נגע במנגנון האוטומטי. אם בינתיים זיהוי
 * התנועה של גוגל דיווח (באיחור) על יציאה מהרכב, הצד הנייטיב כבר תזמן
 * שיחה לאיש הקשר - וההורה, שאישר שהכל בסדר, היה מקבל אחרי שתי דקות
 * שיחה לאמא. אישור אחד חייב לסגור הכל.
 */
export async function confirmFromManualCheck(): Promise<void> {
  vehicleDetection.cancelEscalation();
  const state = tripStateService.getSnapshot().state;
  // באמצע נסיעה לא סוגרים את המנגנון האוטומטי - הוא רשת הביטחון.
  if (state !== TripState.ACTIVE && state !== TripState.POSSIBLE_TRIP) {
    await tripStateService.confirmSafe();
  }
}

/**
 * ההורה לחץ "ראיתי, אני מטפל" על תזכורת של נסיעה ידנית.
 *
 * "ראיתי" מספיק, כמו באזהרה האוטומטית: ההורה לא צריך להוכיח שהילדים כבר
 * בחוץ, רק שהוא ראה ומטפל. לכן הנסיעה נסגרת והתזכורות שנשארו מבוטלות -
 * אחרת האזעקה הבאה הייתה מצלצלת על הורה שכבר אמר שהוא מטפל.
 */
export async function confirmManualTrip(tripId: string): Promise<void> {
  const trip = await TripStorage.getTripById(tripId);
  if (!trip) return;
  await cancelReminders(trip.reminderNotificationIds);
  if (trip.status !== 'CONFIRMED') {
    await TripStorage.saveTrip({ ...trip, confirmedAt: new Date().toISOString(), status: 'CONFIRMED' });
  }
  logEvent(TripEventName.USER_CONFIRMED_SAFE, 'אושר מתזכורת של נסיעה ידנית');
  // אותו מרוץ כמו ב-acknowledgeWarning: קודם לטעון מצב, ואז לאשר.
  await ensureEngineReady();
  await confirmFromManualCheck();
}

/**
 * מוודא שההגנה באמת רצה, אם ההורה לא כיבה אותה.
 *
 * בדיקת שטח (16.11, אחרי התקנה מחדש): ההגנה הודלקה בפתיחה הראשונה, לפני
 * שההורה אישר את ההרשאות - ולכן בלי זיהוי תנועה. ההרשאות אושרו כמה שניות
 * אחר כך, אבל אף אחד לא רשם מחדש את המעקב: גוגל לא דיווחה על אף נסיעה
 * שעתיים, עד שההורה פתח שוב את מסך הבית. נקרא מכל חזרה של האפליקציה
 * לחזית ומכל שינוי במסך ההרשאות. זול כשהכל כבר רץ.
 */
export async function ensureProtectionRunning(): Promise<void> {
  try {
    const user = await UserStorage.getUser();
    if (!user || !isAutoProtectionEnabled(user.settings)) return;
    if (await isBlockedBySubscription()) return;
    const motionMissing =
      vehicleDetection.isSupported() && !vehicleDetection.isTracking() && (await vehicleDetection.hasPermission());
    if (!started || motionMissing) {
      await startProtection();
    }
  } catch {
    // לא מקריסים בגלל זה - מסך הבית ינסה שוב בפתיחה הבאה.
  }
}

export function isStarted(): boolean {
  return started;
}

/**
 * נקרא בכל פתיחה של האפליקציה.
 *
 * המודול הנייטיב רושם אירועים גם כשהאפליקציה סגורה לגמרי - זה בדיוק
 * המקרה שבו ההורה יצא מהרכב והאפליקציה לא רצה. כאן אנחנו קוראים את
 * מה שקרה בזמן שלא היינו ומגיבים אליו.
 */
export async function consumePendingVehicleEvent(): Promise<void> {
  /**
   * יציאה שההורה כבר אישר עליה "ראיתי" בהתראה הנייטיב - לא פותחים אותה.
   *
   * בדיקה של הקוד: לחיצה על ההתראה מאשרת ופותחת את האפליקציה. האפליקציה
   * קראה את היציאה, נכנסה לאזהרה, ופתחה להורה את מסך האזהרה - רגע אחרי
   * שהוא לחץ "ראיתי". האישור נסגר מיד אחר כך, אבל המסך נשאר.
   */
  const pending = vehicleDetection.getPendingEvent();
  if (pending?.type === 'EXIT_VEHICLE' && acknowledgedSince(pending.at)) {
    vehicleDetection.clearPendingEvent();
    logEvent(TripEventName.VEHICLE_EXIT_DETECTED, 'כבר אושר "ראיתי" בהתראה');
  } else {
    await handlePendingVehicleEvent();
  }
  await consumeNativeConfirmation();
}

/**
 * ההורה לחץ "ראיתי, אני מטפל" על התראה שהצד הנייטיב הציג - כשה-JavaScript
 * לא רץ. הצד הנייטיב כבר ביטל את השיחה לאיש הקשר; כאן מסיימים את
 * האירוע גם במכונת המצבים, ומבטלים את האזעקה שה-JavaScript תזמן.
 *
 * רץ אחרי טיפול באירוע היציאה, בכוונה: אם שניהם קרו בזמן שהאפליקציה
 * הייתה סגורה, היציאה פותחת את האירוע והאישור סוגר אותו - באותה ריצה.
 */
async function consumeNativeConfirmation(): Promise<void> {
  const confirmedAt = vehicleDetection.consumeConfirmation();
  if (!confirmedAt) return;

  await closeManualTripsAfterAck(confirmedAt);

  const snapshot = tripStateService.getSnapshot();
  if (!tripStateService.needsAttention(snapshot.state)) return;

  logEvent(TripEventName.USER_CONFIRMED_SAFE, 'אושר מהתראה נייטיב');
  await tripStateService.confirmSafe();
}

async function handlePendingVehicleEvent(): Promise<void> {
  const pending = vehicleDetection.getPendingEvent();
  if (!pending) return;

  vehicleDetection.clearPendingEvent();

  if (pending.type === 'ENTER_VEHICLE') {
    await tripStateService.onVehicleEnter();
    return;
  }

  if (pending.type === 'EXIT_VEHICLE') {
    /**
     * התרחיש שהקוד הזה קיים בשבילו:
     *
     * ההורה נסע והאפליקציה הייתה סגורה לגמרי כל הנסיעה. המודול הנייטיב
     * רשם כניסה, אחר כך יציאה, ושלח את ההתראה. ההורה לוחץ על ההתראה
     * והאפליקציה עולה - אבל מכונת המצבים שלה במצב IDLE, כי היא מעולם
     * לא ראתה את הנסיעה. יציאה מרכב במצב IDLE מתפרשת אצלה כ"ההורה נסע
     * ברכב של מישהו אחר" והיא מתעלמת ממנה, ולכן הלחיצה על ההתראה לא
     * הייתה מובילה לשום מסך בדיקה.
     *
     * הפתרון: אם המודול הנייטיב יודע לספר שקדמה ליציאה כניסה לרכב, אנחנו
     * משחזרים קודם את הכניסה הזו. המכונה נכנסת ל-ACTIVE עם זמן התחלה
     * אמיתי, ואז היציאה מתפרשת נכון.
     *
     * וכשגוגל פספסה את הכניסה: באג שנמצא בבדיקת קוד. קודם המכונה התעלמה
     * מהיציאה - אבל הצד הנייטיב לא מתעלם. הוא כבר הציג התראה ותזמן אזעקה
     * ושיחה לאיש הקשר. האפליקציה הראתה מסך בית רגוע, בלי כפתור "ראיתי",
     * בזמן שהשיחה בדרך. עכשיו מתחילים את הנסיעה מרגע היציאה, כדי שמה
     * שהאפליקציה מראה יתאים למה שבאמת קורה בטלפון.
     */
    const state = tripStateService.getSnapshot().state;
    const hasKnownTrip = state !== TripState.IDLE && state !== TripState.CONFIRMED_SAFE;
    const enteredBeforeExit = pending.enteredAt > 0 && pending.enteredAt <= pending.at;

    // יציאה ישנה בלי כניסה ידועה: כמו קודם, רק ליומן. ראה
    // UNKNOWN_ENTRY_EXIT_MAX_AGE_MINUTES.
    const recentEnough =
      Date.now() - pending.at <= config.UNKNOWN_ENTRY_EXIT_MAX_AGE_MINUTES * 60_000;
    if (!hasKnownTrip && !enteredBeforeExit && !recentEnough) {
      logEvent(TripEventName.VEHICLE_EXIT_DETECTED, 'יציאה ישנה בלי כניסה ידועה - לא נפתחה אזהרה');
      return;
    }

    if (!hasKnownTrip) {
      logEvent(
        TripEventName.VEHICLE_ENTER_DETECTED,
        enteredBeforeExit ? 'שוחזר מהמודול הנייטיב' : 'לא נקלטה כניסה - הצד הנייטיב כבר התריע'
      );
      await tripStateService.onVehicleEnter(enteredBeforeExit ? pending.enteredAt : pending.at);
    }

    warningFromNativeExit = true;
    try {
      await tripStateService.onVehicleExit(locationService.getLastSample(), pending.at);
    } finally {
      warningFromNativeExit = false;
    }
  }
}

/**
 * מה שקורה בעליית האפליקציה, בסדר הנכון.
 *
 * קודם משחזרים את המצב מהדיסק, ורק אחר כך קוראים את מה שהמודול הנייטיב
 * רשם. הסדר ההפוך היה גורם לאירוע נייטיב ליפול על מצב ריק ולהימחק.
 */
let engineReady: Promise<void> | null = null;

/**
 * מוודא שמכונת המצבים מוכנה לפעול — גם בהקשר רקע, בלי שום מסך.
 *
 * למה זה קריטי: כשאנדרואיד מעיר את האפליקציה לאירוע רקע, הוא מריץ הקשר
 * JavaScript נקי. אף מסך לא נטען, ולכן `setHandlers` מעולם לא נקרא.
 * בלי המאתחל הזה, מכונת המצבים הייתה מחליטה נכון לחלוטין לשלוח אזהרה,
 * מבקשת את האפקט — ואף אחד לא היה מבצע אותו. ההסלמה פשוט לא הייתה
 * מתוזמנת, וההורה היה מקבל אזהרה ראשונה ואז שקט.
 *
 * רץ פעם אחת בלבד לכל הקשר, ולכן בטוח לקרוא לו בתחילת כל משימת רקע.
 */
export function ensureEngineReady(): Promise<void> {
  if (!engineReady) {
    const attempt = (async () => {
      await loadPersistedEvents();
      tripStateService.setHandlers(handlers);
      tripStateService.setTickContext(motionTickContext);
      await tripStateService.hydrate();
    })();
    engineReady = attempt;
    /**
     * כישלון אחד לא נשמר לתמיד. בלי זה, אם הטעינה נכשלה פעם אחת (למשל קריאת
     * דיסק מיד אחרי הפעלת הטלפון), כל ריצה של משימת המיקום חיכתה להבטחה שכבר
     * נכשלה - והגיבוי לפי מיקום היה מת עד סגירת התהליך. בדיקת שטח 9.12: אחרי
     * הפעלת הטלפון לא נרשם אף מיקום במשך שעות, בזמן שמעקב המיקום "פעיל".
     */
    attempt.catch((error) => {
      if (engineReady === attempt) engineReady = null;
      logEvent(TripEventName.PERMISSION_CHANGED, `טעינת המנוע נכשלה: ${String(error)}`);
    });
  }
  return engineReady;
}

export async function restoreAfterRestart(): Promise<void> {
  // דרך ensureEngineReady ולא טעינה נפרדת: טעינה שנייה מהדיסק שמסתיימת
  // אחרי ש"ראיתי" כבר אושר הייתה מחזירה לזיכרון את האזהרה הישנה.
  await ensureEngineReady();
  await syncNativeConfig();

  /**
   * מפעילים את מנוע הזמן כבר כאן ולא רק במסך הבית.
   *
   * הסיבה: כשההורה לוחץ על התראה והאפליקציה עולה מאפס, היא נפתחת ישר
   * במסך האזהרה ומסך הבית לא נטען בכלל. עד עכשיו זה אמר שהמנוע לא רץ,
   * והמצב על המסך היה קופא. המנוע עצמו לא צורך הרשאות ולא מדליק GPS -
   * הוא רק מאזין לדגימות ומפעיל פעימת זמן, ולכן אין בעיה להפעיל אותו
   * תמיד. מעקב המיקום עצמו עדיין נדלק רק דרך startProtection.
   */
  tripStateService.startEngine();

  await consumePendingVehicleEvent();
}

/**
 * ההורה לחץ "ראיתי, אני מטפל" על אזהרה אוטומטית.
 *
 * באג מבדיקת שטח: אחרי הלחיצה ההתראות המשיכו להגיע. כשהאפליקציה סגורה,
 * הלחיצה מעירה אותה - והאישור נשלח למכונה לפני שהמצב נטען מהדיסק. המכונה
 * עוד חשבה שאין אזהרה, התעלמה מהאישור, ושום דבר לא בוטל.
 *
 * לכן שני דברים: מחכים שהמצב ייטען לפני האישור, ומבטלים את כל מה שתוזמן
 * **בכל מקרה**, בלי קשר למה שהמכונה חושבת. הורה שאמר "ראיתי" לא אמור
 * לשמוע עוד צלצול אחד, גם אם משהו בדרך השתבש.
 */
/**
 * "ראיתי" אחד סוגר הכל - גם נסיעה ידנית שההורה שכח לסיים.
 *
 * בקשת הבעלים (16.11): ההורה הוריד את הילדים ולא סיים את הנסיעה הידנית
 * באפליקציה. הוא אישר את האזהרה האוטומטית, ובכל זאת המשיכו להגיע תזכורות
 * "הנסיעה עדיין פעילה" ותזכורות בדיקה. רק נסיעות שהתחילו לפני האישור:
 * נסיעה חדשה שהתחילה אחריו לא קשורה אליו.
 */
async function closeManualTripsAfterAck(ackAt: number): Promise<void> {
  const candidates = [await TripStorage.getActiveTrip(), await TripStorage.getPendingConfirmationTrip()];
  const seen = new Set<string>();
  for (const trip of candidates) {
    if (!trip || seen.has(trip.id) || trip.status === 'CONFIRMED') continue;
    seen.add(trip.id);
    if (new Date(trip.startTime).getTime() > ackAt) continue;
    await cancelReminders(trip.startNotificationIds);
    await cancelReminders(trip.reminderNotificationIds);
    const at = new Date(ackAt).toISOString();
    await TripStorage.saveTrip({ ...trip, endTime: trip.endTime ?? at, confirmedAt: at, status: 'CONFIRMED' });
    logEvent(TripEventName.USER_CONFIRMED_SAFE, 'נסגרה גם הנסיעה הידנית');
  }
}

export async function acknowledgeWarning(via: string = 'מהתראה'): Promise<void> {
  // ראשון, ובלי לחכות לכלום: האזעקה והשיחה בצד הנייטיב.
  vehicleDetection.cancelEscalation();

  await ensureEngineReady();
  await tripStateService.confirmSafe();

  const ids = await TripStateStorage.loadWarningIds();
  await cancelWarningLadder(ids);
  await TripStateStorage.clearWarningIds();
  await closeManualTripsAfterAck(Date.now());
  logEvent(TripEventName.USER_CONFIRMED_SAFE, `ראיתי, אני מטפל (${via})`);
}
