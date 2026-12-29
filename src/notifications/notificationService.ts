import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { Trip, ReminderSettings } from '../models';
import { config } from '../config';
import { getReminderDefs, getTripStartNotificationDefs } from './reminderLogic';
import { AUTO_CALL_SUPPORTED } from '../content/autoCall';
import { t, tg, tgHe, AddressForm, getAddressForm } from '../i18n';
import { alarmSoundFile, firstWarningSoundFile, voiceEnabled, voiceReminderText } from '../content/voiceAlerts';
import * as UserStorage from '../storage/UserStorage';

export { isReminderDeadlinePassed, getTripActiveReminderMinutes } from './reminderLogic';

/**
 * בונה טריגר של "עוד X דקות".
 *
 * חשוב: גרסאות חדשות של expo-notifications דורשות שדה type מפורש בטריגר.
 * בלעדיו הקריאה נכשלת וההתראה פשוט לא מתוזמנת - בשקט, כי השגיאה נבלעת
 * ב-try/catch. זו הסיבה שהתזכורות המושהות לא הגיעו אף פעם, בעוד שההתראות
 * המיידיות (trigger: null) עבדו כרגיל.
 */
function secondsFromNow(seconds: number): Notifications.NotificationTriggerInput {
  return {
    type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
    seconds: Math.max(1, Math.round(seconds)),
    repeats: false,
  };
}

function minutesFromNow(minutes: number): Notifications.NotificationTriggerInput {
  return secondsFromNow(minutes * 60);
}

/** לוג עזר בפיתוח: כמה התראות באמת ממתינות כרגע במערכת. */
async function logPendingCount(context: string): Promise<void> {
  if (!__DEV__) return;
  try {
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    console.log(`[notifications] ${context}: ${pending.length} התראות ממתינות`);
  } catch {
    // לוג בלבד - לא משנה אם נכשל.
  }
}

// איך ההתראה מוצגת כשהאפליקציה פתוחה ברקע (חובה להגדיר, אחרת iOS/Android
// לא בהכרח מציגים אותה כשהאפליקציה ברקע).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * ערוצי ההתראות של אנדרואיד.
 *
 * זה החלק הכי חשוב בקובץ מבחינת בטיחות, ולכן ההסבר המלא.
 *
 * מאנדרואיד 8 ומעלה, **הערוץ** הוא שקובע אם ההתראה תשמיע צליל, תרטיט,
 * ותקפוץ על המסך. השדה `priority` שעל ההתראה עצמה לא עושה כלום. קודם
 * אזהרות ההגנה נשלחו בלי לציין ערוץ כלל, ולכן נחתו בערוץ ברירת המחדל
 * והגיעו בשקט מוחלט. בבדיקת שטח ראשונה ההורה גילה אותן רק כשהסתכל
 * על המסך במקרה - כלומר המערכת עבדה מושלם ופשוט לא הגיעה אליו.
 *
 * WARNING_CHANNEL משתמש ב-usage של **שעון מעורר** ולא של התראה רגילה.
 * המשמעות: הצליל מתנגן בעוצמת ההתראות של שעון מעורר, ובדרך כלל נשמע גם
 * כשהטלפון במצב שקט או רטט. זו החלטה מכוונת - זה הרגע היחיד במוצר שבו
 * מותר לנו להיות רועשים.
 *
 * **מזהי הערוצים כוללים מספר גרסה.** אנדרואיד לא מאפשר לשנות הגדרות של
 * ערוץ קיים: אם ניצור מחדש ערוץ עם אותו מזהה, ההגדרות הישנות יישארו.
 * לכן כל שינוי בהתנהגות מחייב מזהה חדש, אחרת התיקון לא יגיע למי שכבר
 * התקין את האפליקציה.
 */
/** האזהרה הראשונה. מורגשת, אבל לא מבהילה. */
export const WARNING_CHANNEL_GENTLE = 'vehicle-warning-gentle-v3';
/** מהאזהרה השנייה ואילך. */
export const WARNING_CHANNEL_URGENT = 'vehicle-warning-urgent-v4';
export const REMINDER_CHANNEL = 'safety-check-v2';

/**
 * ערוצים עם הקול "אל תשכח את הילדים ברכב" (משוב בודקים ובקשת הבעלים,
 * 29.12.2026), אחד לכל פנייה, כי צליל של ערוץ קבוע מרגע שנוצר. בעברית בלבד:
 * בשפות אחרות נשארים הערוצים הקודמים, עם הסירנה והצליל הרגיל.
 */
export const WARNING_CHANNEL_GENTLE_VOICE = { male: 'vehicle-warning-gentle-v4-m', female: 'vehicle-warning-gentle-v4-f' };
export const WARNING_CHANNEL_URGENT_VOICE = { male: 'vehicle-warning-urgent-v5-m', female: 'vehicle-warning-urgent-v5-f' };

export function gentleChannelFor(form: AddressForm = getAddressForm()): string {
  return voiceEnabled() ? WARNING_CHANNEL_GENTLE_VOICE[form] : WARNING_CHANNEL_GENTLE;
}

export function urgentChannelFor(form: AddressForm = getAddressForm()): string {
  return voiceEnabled() ? WARNING_CHANNEL_URGENT_VOICE[form] : WARNING_CHANNEL_URGENT;
}

/**
 * הנוסח (זכר/נקבה) נקבע מהמשתמש השמור. התראות נבנות לפעמים מתוך משימת
 * רקע, כשהאפליקציה עוד לא טענה את המשתמש - ואז העותק בזיכרון עדיין על
 * ברירת המחדל. קריאה אחת מהדיסק מעדכנת אותו (ראה UserStorage.getUser).
 */
async function loadAddressForm(): Promise<void> {
  try {
    await UserStorage.getUser();
  } catch {
    // נשארים עם מה שבזיכרון.
  }
}
export const STATUS_CHANNEL = 'trip-status-v2';

/**
 * קטגוריית האזהרה, שמוסיפה כפתור "ראיתי, אני מטפל" על ההתראה עצמה.
 *
 * הכיתוב הוא "ראיתי" ולא "כולם יצאו", בכוונה: ההורה לא צריך להוכיח
 * שהילדים כבר בחוץ, רק שהוא ראה ומטפל. מאותו רגע לא תצא שום שיחה.
 *
 * למה זה חשוב דווקא כאן: האזהרות הדחופות מנגנות צליל ארוך בעוצמת
 * אזעקה. ברגע שההורה כבר שם לב, הצליל הופך למטרד — והוא צריך דרך
 * לעצור אותו **מיד**, בלי לחפש את האפליקציה ובלי לנווט בתוכה.
 * לחיצה על הכפתור סוגרת את ההתראה (ואיתה את הצליל) ומבטלת את כל
 * שאר השרשרת.
 *
 * opensAppToForeground נשאר true בכוונה. עם false, לחיצה על הכפתור
 * לא הייתה מטופלת בכלל כשהאפליקציה סגורה לגמרי — וזה בדיוק המצב
 * שבו רוב האזהרות מגיעות.
 */
export const WARNING_CATEGORY = 'vehicle-warning';

/**
 * שדות שרק אייפון קורא. באנדרואיד הערוץ קובע צליל ועוצמה, ובאייפון אין
 * ערוצים - ולכן זה נקבע על כל התראה בנפרד:
 *
 * - interruptionLevel 'timeSensitive': האזהרה עוקפת את מצבי "ריכוז"
 *   (נהיגה, שינה). בלי זה, הורה שהטלפון שלו במצב "נהיגה" לא יראה כלום.
 *   דורש את ההרשאה com.apple.developer.usernotifications.time-sensitive
 *   ב-app.json.
 * - באזעקה: הצליל שלנו באורך 12 שניות במקום צליל מערכת קצר.
 *
 * לא עוקף מצב שקט - את זה רק Critical Alerts, שדורש אישור מיוחד מאפל.
 */
function iosAlertFields(urgent: boolean, soundOn = true): Partial<Notifications.NotificationContentInput> {
  if (Platform.OS !== 'ios') return {};
  if (!soundOn) return { interruptionLevel: 'timeSensitive' };
  const first = firstWarningSoundFile();
  return {
    interruptionLevel: 'timeSensitive',
    ...(urgent ? { sound: alarmSoundFile() } : first ? { sound: first } : {}),
  };
}
export const ACTION_CONFIRM_SAFE = 'CONFIRM_SAFE';

/**
 * בשתי הפלטפורמות: באייפון הכפתור "ראיתי" חשוב אפילו יותר, כי אין שם
 * שיחה אוטומטית - ההתראות הן כל מה שיש.
 *
 * בעברית הכיתוב תלוי בפנייה ("אני מטפל" / "אני מטפלת"), ולכן הקטגוריה
 * נרשמת מחדש כשהפנייה משתנה (addressFormService).
 */
export async function registerWarningCategory(form: AddressForm = getAddressForm()): Promise<void> {
  try {
    await Notifications.setNotificationCategoryAsync(WARNING_CATEGORY, [
      {
        identifier: ACTION_CONFIRM_SAFE,
        buttonTitle: tg('ראיתי, אני מטפל', 'ראיתי, אני מטפלת', undefined, form),
        options: { opensAppToForeground: true },
      },
    ]);
  } catch {
    // בלי הכפתור ההתראה עדיין עובדת, רק פחות נוחה.
  }
}
void registerWarningCategory();

if (Platform.OS === 'android') {
  /**
   * האזהרה הראשונה: צליל התראה רגיל ורטט קצר.
   *
   * בכוונה לא בעוצמת שעון מעורר. ברוב המקרים ההורה פשוט עסוק בפריקת
   * הרכב והכל בסדר, והתראה מבהילה ברגע הזה היא מה שגורם להורים לכבות
   * התראות - ואז הם מאבדים גם את האזהרות שבאמת חשובות.
   */
  Notifications.setNotificationChannelAsync(WARNING_CHANNEL_GENTLE, {
    name: t('אזהרה ראשונה'),
    description: t('התזכורת הראשונה כשזוהתה יציאה מהרכב.'),
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [0, 300, 150, 300],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  }).catch(() => {
    // לא קריטי אם זה נכשל - עדיין ננסה לשלוח התראות רגילות.
  });

  /**
   * האזהרה הראשונה עם הקול, פעם אחת, ובעוצמת התראה רגילה (בלי audioAttributes
   * של אזעקה) - הכלל שהראשונה עדינה נשמר. האזעקה אחרי דקה היא החזקה.
   * יש בדיקה שנכשלת אם קובץ חסר או לא רשום ב-app.json (voiceAlerts.test.ts).
   */
  if (voiceEnabled()) {
    for (const form of ['male', 'female'] as const) {
      Notifications.setNotificationChannelAsync(WARNING_CHANNEL_GENTLE_VOICE[form], {
        name: form === 'female' ? 'אזהרה ראשונה (קול בלשון נקבה)' : 'אזהרה ראשונה (קול בלשון זכר)',
        description: t('התזכורת הראשונה כשזוהתה יציאה מהרכב.'),
        importance: Notifications.AndroidImportance.HIGH,
        sound: firstWarningSoundFile(form),
        enableVibrate: true,
        vibrationPattern: [0, 300, 150, 300],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      }).catch(() => {});
      Notifications.setNotificationChannelAsync(WARNING_CHANNEL_URGENT_VOICE[form], {
        name: form === 'female' ? 'אזהרה דחופה (קול בלשון נקבה)' : 'אזהרה דחופה (קול בלשון זכר)',
        description: t('מושמעת כשלא הגיבו לאזהרה הראשונה. מומלץ לא לכבות.'),
        importance: Notifications.AndroidImportance.MAX,
        sound: alarmSoundFile(form),
        enableVibrate: true,
        vibrationPattern: [0, 600, 300, 600, 300, 600, 300, 600],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: true,
        audioAttributes: {
          usage: Notifications.AndroidAudioUsage.ALARM,
          contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        },
      }).catch(() => {});
    }
  }

  /**
   * מהאזהרה השנייה ואילך: עוצמת שעון מעורר.
   *
   * שלושה דברים פועלים כאן ביחד, וכל אחד מהם נחוץ:
   *
   * 1. usage של שעון מעורר - הצליל מתנגן בערוץ השמע של האזעקות, ולכן
   *    נשמע גם כשהטלפון במצב שקט או רטט.
   * 2. צליל משלנו באורך 12 שניות במקום צליל המערכת. צליל התראה רגיל
   *    נמשך 2-3 שניות, והורה עם הטלפון בכיס או בתיק פשוט לא ישמע אותו.
   *    12 ולא יותר: אחרי שההורה כבר שם לב, צליל ארוך הופך למטרד,
   *    ויש גם כפתור "ראיתי, אני מטפל" על ההתראה שעוצר אותו מיד.
   * 3. עוצמה MAX + רטט ארוך.
   *
   * בשלב הזה כבר עברו ארבע דקות בלי שום תגובה, וזה מצדיק את הכל.
   */
  Notifications.setNotificationChannelAsync(WARNING_CHANNEL_URGENT, {
    name: t('אזהרה דחופה'),
    description: t('מושמעת כשלא הגיבו לאזהרה הראשונה. מומלץ לא לכבות.'),
    importance: Notifications.AndroidImportance.MAX,
    // שם הקובץ בלבד, בלי נתיב. הפלאגין מעתיק אותו לתוך האפליקציה
    // בזמן הבנייה לפי הרשימה ב-app.json.
    sound: 'warning_alarm.wav',
    enableVibrate: true,
    vibrationPattern: [0, 600, 300, 600, 300, 600, 300, 600],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: true,
    audioAttributes: {
      usage: Notifications.AndroidAudioUsage.ALARM,
      contentType: Notifications.AndroidAudioContentType.SONIFICATION,
    },
  }).catch(() => {
    // כנ"ל.
  });

  // תזכורות המצב הידני. חזקות, אבל לא בעוצמת שעון מעורר - הן נשלחות
  // בעקבות פעולה של ההורה ולא בעקבות חשד.
  Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
    name: t('בדיקת בטיחות'),
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [0, 400, 200, 400],
  }).catch(() => {
    // כנ"ל.
  });

  // ההתראה "נסיעה פעילה" היא חיווי מצב בלבד. היא חייבת להיות שקטה -
  // הורה שמקבל צליל בכל פעם שהוא מתחיל נסיעה יכבה את ההתראות כולן,
  // ויאבד גם את האזהרות שבאמת חשובות.
  Notifications.setNotificationChannelAsync(STATUS_CHANNEL, {
    name: t('מצב נסיעה'),
    importance: Notifications.AndroidImportance.LOW,
    sound: null,
    enableVibrate: false,
  }).catch(() => {
    // כנ"ל.
  });
}

/**
 * מבקש הרשאת התראות אם עוד לא נתבקשה. לא מקריס את האפליקציה אם המשתמש
 * מסרב (סעיף 27) - פשוט מחזיר false, וקוראים לפונקציה יכולים להמשיך הלאה
 * בלי תזכורות.
 */
/**
 * בודק אם הרשאת ההתראות כבר ניתנה, **בלי לבקש אותה**.
 *
 * ההפרדה מ-requestNotificationPermission חשובה: מסך ההרשאות צריך להציג
 * את המצב הקיים כשהוא נפתח, ואסור לו לפתוח דיאלוג בקשה מעצמו רק בגלל
 * שההורה נכנס להסתכל.
 */
export async function hasNotificationPermission(): Promise<boolean> {
  try {
    const existing = await Notifications.getPermissionsAsync();
    return existing.granted;
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    // משתמשים ב-granted (בוליאני) ולא ב-status: זה השדה היציב בין הגרסאות,
    // והוא גם מה שנשאר תקין כשההגדרות של המשתמש חלקיות (למשל התראות שקטות).
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch (error) {
    console.warn('[notifications] נכשלה בקשת הרשאה', error);
    return false;
  }
}

/**
 * מתזמן את שלוש התזכורות עבור נסיעה, ומחזיר את מזהי ההתראות כדי שיהיה
 * אפשר לבטל אותן אם המשתמש מאשר לפני שהן נשלחות.
 */
export async function scheduleSafetyCheckReminders(
  trip: Trip,
  settings: ReminderSettings
): Promise<string[]> {
  await loadAddressForm();
  const granted = await requestNotificationPermission();
  if (!granted) return [];

  const ids: string[] = [];
  for (const reminder of getReminderDefs(settings)) {
    const channelId = reminder.urgent ? urgentChannelFor() : REMINDER_CHANNEL;
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: t('עוצרים רגע'),
          body: reminder.body,
          sound: settings.soundEnabled,
          // התזכורות הדחופות מקבלות את אותו כפתור "ראיתי, אני מטפל" כמו
          // האזהרה האוטומטית. tripId ב-data הוא מה שמאפשר ל-_layout לדעת
          // שזו נסיעה ידנית ולאשר אותה.
          ...(reminder.urgent
            ? {
                categoryIdentifier: WARNING_CATEGORY,
                priority: Notifications.AndroidNotificationPriority.MAX,
                ...iosAlertFields(true, settings.soundEnabled),
              }
            : {}),
          data: { tripId: trip.id, target: 'safety-check' },
        },
        trigger:
          reminder.minutes > 0
            ? { ...minutesFromNow(reminder.minutes), channelId }
            : { channelId },
      });
      ids.push(id);
    } catch (error) {
      console.warn('[notifications] נכשל תזמון תזכורת', error);
    }
  }
  await logPendingCount('אחרי תזמון תזכורות בדיקת בטיחות');
  return ids;
}

/**
 * מתזמן את ההתראות של תחילת הנסיעה: התראה מיידית שנשארת במרכז ההתראות,
 * ותזכורת מאוחרת יותר אם הנסיעה עדיין לא הסתיימה. שתיהן מסומנות
 * target: 'active' כדי שלחיצה עליהן תחזיר את המשתמש למסך הנסיעה הפעילה
 * (ומשם הוא יכול לסיים נסיעה), ולא ישר למסך בדיקת הבטיחות.
 */
export async function scheduleTripStartNotifications(
  trip: Trip,
  settings: ReminderSettings,
  wish?: string
): Promise<string[]> {
  const granted = await requestNotificationPermission();
  if (!granted) return [];

  const ids: string[] = [];
  for (const def of getTripStartNotificationDefs(settings, wish)) {
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: def.title,
          body: def.body,
          sound: def.useSound ? settings.soundEnabled : false,
          sticky: def.sticky,
          data: { tripId: trip.id, target: 'active' },
        },
        // חיווי "נסיעה פעילה" הולך לערוץ השקט, והתזכורת שאחריו לערוץ
        // שנשמע. בלי ההפרדה הזו או שהחיווי מצלצל לחינם, או שהתזכורת
        // האמיתית נבלעת.
        trigger: def.minutes > 0
          ? {
              ...minutesFromNow(def.minutes),
              channelId: def.useSound ? REMINDER_CHANNEL : STATUS_CHANNEL,
            }
          : { channelId: def.useSound ? REMINDER_CHANNEL : STATUS_CHANNEL },
      });
      ids.push(id);
    } catch (error) {
      console.warn('[notifications] נכשל תזמון התראת תחילת נסיעה', error);
    }
  }
  await logPendingCount('אחרי תזמון התראות תחילת נסיעה');
  return ids;
}

/**
 * מבטל התראות שעוד לא נשלחו, וגם מסיר משורת ההתראות כאלה שכבר נשלחו.
 * שני הצעדים נחוצים: ביטול לבדו משאיר את ההתראה המיידית תלויה על המסך
 * גם אחרי שהמשתמש כבר סיים את הנסיעה או אישר שכולם יצאו.
 */
export async function cancelReminders(ids: string[] | undefined): Promise<void> {
  if (!ids || ids.length === 0) return;
  for (const id of ids) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      // כבר בוטלה או כבר נשלחה - לא קריטי, ממשיכים.
    }
    try {
      await Notifications.dismissNotificationAsync(id);
    } catch {
      // ההתראה לא נמצאת בשורת ההתראות - לא קריטי.
    }
  }
}

/**
 * שרשרת האזהרות המלאה (סעיפים 15, 19, 20), מתוזמנת בבת אחת.
 *
 * זו הנקודה החשובה ביותר בקובץ הזה, ולכן ההסבר הארוך.
 *
 * הדרך המתבקשת לממש הסלמה היא טיימר באפליקציה: לשלוח אזהרה, לחכות שתי
 * דקות, לבדוק אם ההורה הגיב, ואם לא - לשלוח את השנייה. זה מה שהיה כאן
 * קודם, וזה לא עובד. טיימר של JavaScript רץ רק כל עוד האפליקציה חיה.
 * אנדרואיד סוגר אפליקציות ברקע, הטלפון נכנס לשינה, וההורה בעצמו עלול
 * לסגור אותה. בכל אחד מהמקרים האלה ההורה היה מקבל את האזהרה הראשונה
 * ואז שקט מוחלט - בדיוק התרחיש שהמוצר קיים כדי למנוע.
 *
 * לכן כל שלוש האזהרות נמסרות למערכת ההפעלה כבר ברגע הראשון. מערכת
 * ההפעלה תמסור אותן גם אם האפליקציה מתה מזמן. המחיר הוא שצריך לבטל
 * אותן במפורש ברגע שההורה מאשר - וזה מה ש-cancelWarningLadder עושה.
 *
 * הניסוח בכל שלוש מכוון: אף פעם לא "שכחת ילד ברכב" - המערכת לא יודעת
 * את זה ואסור לה לטעון שהיא יודעת. רק שאלה שמחזירה את ההורה לבדוק.
 */
export async function scheduleWarningLadder(
  startedAt: number = Date.now(),
  { includeUrgent = true }: { includeUrgent?: boolean } = {}
): Promise<string[]> {
  await loadAddressForm();
  const granted = await requestNotificationPermission();
  if (!granted) return [];

  /**
   * שני שלבים בלבד: התראה עדינה ואזעקה. את השלב השלישי - הספירה לאחור
   * והשיחה לאיש הקשר - מבצע הצד הנייטיב (EscalationScheduler), כי הוא
   * חייב לעבוד גם כשהטלפון נעול והאפליקציה מתה.
   *
   * הזמנים מחושבים מ-startedAt, הרגע שבו היציאה מהרכב זוהתה באמת, ולא
   * מעכשיו. כשהזיהוי קורה בצד הנייטיב, ה-JavaScript מגיע אליו לפעמים
   * עשרות שניות אחר כך; בלי העיגון הזה האזעקה הייתה זזה קדימה בזמן.
   * שלב שזמנו כבר עבר - מדלגים עליו: את ההתראה הראשונה במקרה כזה הצד
   * הנייטיב כבר הציג בעצמו.
   */
  const now = Date.now();
  const steps = [
    {
      at: startedAt + config.FIRST_WARNING_DELAY_SECONDS * 1000,
      channelId: gentleChannelFor(),
      title: tg('רגע לפני שאתה ממשיך', 'רגע לפני שאת ממשיכה'),
      // מה שהקול אומר (בעברית). בשפות אחרות - השאלה הרגילה.
      body: voiceReminderText(),
      urgent: false,
    },
    {
      at: startedAt + (config.FIRST_WARNING_DELAY_SECONDS + config.SECOND_WARNING_DELAY_SECONDS) * 1000,
      channelId: urgentChannelFor(),
      title: t('חשוב לבדוק את הרכב עכשיו'),
      // באייפון אין שיחה אוטומטית - לא מבטיחים אותה. ראה autoCall.ts.
      body: AUTO_CALL_SUPPORTED
        ? tgHe(
            'אל תשכח את הילדים ברכב! בדקת שכולם יצאו? אם לא תאשר, נתקשר לאיש הקשר שלך.',
            'אל תשכחי את הילדים ברכב! בדקת שכולם יצאו? אם לא תאשרי, נתקשר לאיש הקשר שלך.',
            'לא התקבל אישור. אם לא תאשר, נתקשר לאיש הקשר שלך.'
          )
        : tgHe(
            'אל תשכח את הילדים ברכב! בדקת שכולם יצאו?',
            'אל תשכחי את הילדים ברכב! בדקת שכולם יצאו?',
            'לא התקבל אישור. בדקת שכל הילדים יצאו מהרכב?'
          ),
      urgent: true,
    },
  ];

  const ids: string[] = [];
  for (const step of includeUrgent ? steps : steps.slice(0, 1)) {
    const inMs = step.at - now;
    // יותר מחמש שניות בעבר - כבר לא רלוונטי.
    if (inMs < -5000) continue;
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: step.title,
          body: step.body,
          sound: true,
          // כפתור "ראיתי, אני מטפל" על ההתראה עצמה.
          categoryIdentifier: WARNING_CATEGORY,
          // priority לבדו לא עושה כלום מאנדרואיד 8 ומעלה - הערוץ הוא
          // שקובע. הוא נשאר כאן בשביל מכשירים ישנים יותר.
          priority: Notifications.AndroidNotificationPriority.MAX,
          ...iosAlertFields(step.urgent),
          data: { target: 'warning' },
        },
        trigger:
          inMs > 1000
            ? { ...secondsFromNow(inMs / 1000), channelId: step.channelId }
            : { channelId: step.channelId },
      });
      ids.push(id);
    } catch (error) {
      // כישלון של שלב אחד לא מבטל את השאר - עדיף אזהרה חלקית מכלום.
      console.warn('[notifications] נכשל תזמון שלב באזהרה', error);
    }
  }

  await logPendingCount('אחרי תזמון שרשרת אזהרות');
  return ids;
}

/**
 * מבטל את שרשרת האזהרות ומסיר גם את מה שכבר הוצג.
 * נקרא ברגע שההורה מאשר שכולם איתו, ובאיפוס האירוע.
 */
export async function cancelWarningLadder(ids: string[] | undefined): Promise<void> {
  await cancelReminders(ids);
}

/**
 * מנקה הכל - משמש באיפוס נתונים, כדי שלא תישאר תלויה בטלפון התראה של
 * נסיעה שכבר נמחקה (במיוחד ההתראה ה"דביקה" של תחילת נסיעה ב-Android).
 */
export async function cancelAllNotifications(): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // לא קריטי.
  }
  try {
    await Notifications.dismissAllNotificationsAsync();
  } catch {
    // לא קריטי.
  }
}

/**
 * "בדוק את ההגנה" כשאין מודול נייטיב (אייפון): אזעקת בדיקה מיידית, באותו
 * ערוץ ובאותם שדות כמו אזעקה אמיתית. מחזיר false כשההתראות חסומות.
 */
export async function sendTestAlarmNotification(): Promise<boolean> {
  await loadAddressForm();
  if (!(await hasNotificationPermission())) return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: t('בדיקה: כך תישמע האזעקה'),
        body: t('זו רק בדיקה, אין שום דבר לעשות.'),
        sound: true,
        priority: Notifications.AndroidNotificationPriority.MAX,
        ...iosAlertFields(true),
      },
      trigger: Platform.OS === 'android' ? { channelId: urgentChannelFor() } : null,
    });
    return true;
  } catch {
    return false;
  }
}
