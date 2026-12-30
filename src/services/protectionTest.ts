import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as vehicleDetection from '../../modules/vehicle-detection';
import type { AlarmTestResult } from '../../modules/vehicle-detection';
import * as locationService from './locationService';
import { hasNotificationPermission, sendTestAlarmNotification } from '../notifications/notificationService';
import { UserStorage } from '../storage';
import { isAutoProtectionEnabled } from '../models';
import { AUTO_CALL_SUPPORTED } from '../content/autoCall';
import { t, tg } from '../i18n';

/**
 * "בדוק את ההגנה" (בקשת הבעלים, 24.11).
 *
 * עד עכשיו הורה שמע את האזעקה לראשונה ביום שבאמת שכח - וגילה אז אם היא
 * מושתקת, חסומה או חלשה. הבדיקה מצלצלת את האזעקה האמיתית (בלי שיחה) ובודקת
 * כל דבר שיכול לחסום אזהרה. ההחלטה מה להציג נמצאת בפונקציה טהורה, כדי שאפשר
 * לבדוק אותה בלי טלפון.
 */

export type TestAction =
  | 'permissions'
  | 'notificationSettings'
  | 'appSettings'
  | 'samsungBattery'
  | 'settings'
  | 'emergencyContact';

export interface TestItem {
  ok: boolean;
  text: string;
  action?: TestAction;
}

export interface TestInput {
  alarm: AlarmTestResult | null;
  alarmSent: boolean;
  notifications: boolean;
  locationBackground: boolean;
  motionSupported: boolean;
  motion: boolean;
  battery: boolean;
  exactAlarm: boolean;
  /** "מוגבל" בשימוש בסוללה (אנדרואיד 9 ומעלה). */
  backgroundRestricted?: boolean;
  /** סמסונג: יש לה רשימת "אפליקציות במצב שינה" שאין דרך לבדוק מתוך האפליקציה. */
  samsung?: boolean;
  protectionOn: boolean;
  hasContact: boolean;
}

export function buildTestReport(input: TestInput): TestItem[] {
  const items: TestItem[] = [];

  if (!input.protectionOn) {
    items.push({ ok: false, text: t('ההגנה האוטומטית כבויה בהגדרות.'), action: 'settings' });
  }
  if (!input.notifications || input.alarm?.notificationsEnabled === false) {
    items.push({ ok: false, text: t('ההתראות של האפליקציה חסומות. בלעדיהן שום אזהרה לא תגיע.'), action: 'notificationSettings' });
  } else if (input.alarm?.channelBlocked) {
    items.push({
      ok: false,
      text: t('הקטגוריה "אזעקה ושיחה לאיש קשר" כבויה בהגדרות ההתראות של הטלפון.'),
      action: 'notificationSettings',
    });
  } else if (input.alarmSent) {
    items.push({ ok: true, text: t('האזעקה צלצלה עכשיו. שמעת אותה?') });
  }

  if (input.alarm) {
    const { alarmVolumeBefore: v, alarmVolumeMax: max } = input.alarm;
    if (v === 0) {
      items.push({
        ok: false,
        text: t('עוצמת האזעקות בטלפון על אפס. בזמן אזעקה האפליקציה מגבירה אותה, אבל כדאי להעלות אותה גם בעצמך.'),
      });
    } else if (max > 0 && v / max < 0.5) {
      items.push({
        ok: true,
        text: t('עוצמת האזעקות בטלפון נמוכה ({v} מתוך {max}). בזמן אזעקה האפליקציה מעלה אותה למקסימום.', { v, max }),
      });
    }
    if (input.alarm.dndOn) {
      items.push({
        ok: false,
        text: tg('"נא לא להפריע" דלוק. ודא שבהגדרות שלו אזעקות מותרות, אחרת האזהרה עלולה להיות שקטה.', '"נא לא להפריע" דלוק. ודאי שבהגדרות שלו אזעקות מותרות, אחרת האזהרה עלולה להיות שקטה.'),
        action: 'notificationSettings',
      });
    }
  }

  if (input.motionSupported && !input.motion) {
    items.push({ ok: false, text: t('אין הרשאת זיהוי תנועה - זה הזיהוי הראשי של יציאה מהרכב.'), action: 'permissions' });
  }
  if (!input.locationBackground) {
    items.push({ ok: false, text: t('אין הרשאת מיקום ברקע.'), action: 'permissions' });
  }
  if (!input.battery) {
    items.push({ ok: false, text: t('חיסכון הסוללה עלול לעכב את האזהרות.'), action: 'permissions' });
  }
  if (input.backgroundRestricted) {
    items.push({
      ok: false,
      text: t('השימוש של האפליקציה בסוללה מוגדר "מוגבל", ולכן האזהרות יגיעו רק כשהיא פתוחה. צריך לשנות ל"ללא הגבלה".'),
      action: 'appSettings',
    });
  }
  if (!input.exactAlarm) {
    items.push({ ok: false, text: t('חסר אישור "התראות ותזכורות" - האזעקה עלולה להגיע באיחור.'), action: 'permissions' });
  }
  if (AUTO_CALL_SUPPORTED && !input.hasContact) {
    items.push({ ok: false, text: tg('אין איש קשר לחירום - אין למי להתקשר אם לא תאשר.', 'אין איש קשר לחירום - אין למי להתקשר אם לא תאשרי.'), action: 'emergencyContact' });
  }

  if (items.every((i) => i.ok)) {
    items.push({ ok: true, text: t('כל ההגדרות תקינות. ההגנה מוכנה.') });
  }
  // סמסונג מרדימה אפליקציות שלא נפתחו כמה ימים, ואין דרך לבדוק את זה מתוך
  // האפליקציה (בדיקת שטח בנוט 20, 30.12.2026: אזהרות באיחור). מציגים תמיד,
  // עם כפתור שפותח את הגדרות הסוללה של סמסונג.
  if (input.samsung) {
    items.push({
      ok: true,
      text: t('בסמסונג: כדאי לוודא שהאפליקציה לא ברשימת "אפליקציות במצב שינה" או "במצב שינה עמוקה", ולהוסיף אותה ל"אפליקציות שלעולם לא יעברו למצב שינה".'),
      action: 'samsungBattery',
    });
  }
  return items;
}

export async function runProtectionTest(): Promise<TestItem[]> {
  const alarm = vehicleDetection.testAlarm();
  const alarmSent = alarm ? alarm.notificationsEnabled && !alarm.channelBlocked : await sendTestAlarmNotification();
  const perms = await locationService.getPermissions();
  const user = await UserStorage.getUser();
  return buildTestReport({
    alarm,
    alarmSent,
    notifications: await hasNotificationPermission(),
    locationBackground: perms.background,
    motionSupported: vehicleDetection.isSupported(),
    motion: await vehicleDetection.hasPermission(),
    battery: vehicleDetection.isIgnoringBatteryOptimizations(),
    exactAlarm: Platform.OS !== 'android' || vehicleDetection.canScheduleExactAlarms(),
    backgroundRestricted: Platform.OS === 'android' && vehicleDetection.isBackgroundRestricted(),
    samsung: Platform.OS === 'android' && (Device.manufacturer ?? '').toLowerCase().includes('samsung'),
    protectionOn: user ? isAutoProtectionEnabled(user.settings) : true,
    hasContact: !!user?.emergencyContact?.phone,
  });
}
