import { NativeModule, requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

export type VehicleEventType = 'ENTER_VEHICLE' | 'EXIT_VEHICLE';

export interface PendingVehicleEvent {
  type: VehicleEventType;
  /** מתי האירוע זוהה, במילישניות (זמן מערכת). */
  at: number;
  /**
   * מתי זוהתה הכניסה לרכב שקדמה לאירוע, או 0 אם לא זוהתה כזו.
   * מאפשר לדעת שהייתה נסיעה גם אם האפליקציה לא רצה בזמנה.
   */
  enteredAt: number;
}

interface VehicleDetectionNativeModule extends NativeModule {
  startTracking(): Promise<boolean>;
  stopTracking(): Promise<boolean>;
  isTracking(): boolean;
  getPendingEvent(): PendingVehicleEvent | null;
  clearPendingEvent(): void;
  getHistory(): string;
  clearHistory(): void;
  configureEscalation(
    name: string,
    phone: string,
    deadlineMs: number,
    countdownMs: number,
    urgentDelayMs: number,
    ackWindowMs: number
  ): void;
  setSecondContact(name: string, phone: string): void;
  eraseAll(): void;
  scheduleEscalation(callAtMs: number): void;
  cancelEscalation(): void;
  consumeConfirmation(): number;
  setSuppression(untilMs: number, nextOnce: boolean): void;
  consumeSuppressionUsed(): boolean;
  canUseFullScreenIntent(): boolean;
  isIgnoringBatteryOptimizations(): boolean;
  canScheduleExactAlarms(): boolean;
  isBackgroundRestricted(): boolean;
  getLastAckAt(): number;
  setLowBatteryPercent(percent: number): void;
  setMovementEvidence(movingSince: number, updatedAt: number, requiredMs: number): void;
  getPairedDevices(): CarDevice[];
  setCarDevices(devices: CarDevice[]): void;
  getCarDevices(): CarDevice[];
  testAlarm(): AlarmTestResult;
  getAppLanguage(): string;
  isAppLanguageChosen(): boolean;
  setAppLanguage(language: string): boolean;
  setAddressForm(form: string): void;
  restartApp(): void;
}

/** מכשיר בלוטות' (הרכב). הכתובת נשמרת רק בטלפון. */
export interface CarDevice {
  address: string;
  name: string;
}

/** תוצאת "בדוק את ההגנה" מהצד הנייטיב. */
export interface AlarmTestResult {
  notificationsEnabled: boolean;
  channelBlocked: boolean;
  dndOn: boolean;
  alarmVolumeBefore: number;
  alarmVolumeMax: number;
}

/** רשומה ביומן האבחון הנייטיב. אין בה מיקום - רק סוג, שעה ופרטים טכניים. */
export interface NativeHistoryEntry {
  type: string;
  at: number;
  detail: string;
}

/**
 * requireOptionalNativeModule ולא requireNativeModule - בכוונה.
 *
 * המודול קיים רק באנדרואיד, ורק בבנייה מותאמת. באייפון או ב-Expo Go הוא
 * פשוט לא יהיה, וכל הפונקציות כאן יחזירו ערכי ברירת מחדל שקטים במקום
 * להקריס את האפליקציה. זה מאפשר לנו להמשיך לפתח ולבדוק את שאר האפליקציה
 * בכל סביבה, בלי שהזיהוי האוטומטי יהיה תנאי להרצה.
 */
const native = requireOptionalNativeModule<VehicleDetectionNativeModule>('VehicleDetection');

/** true רק במכשיר אנדרואיד עם בנייה שכוללת את המודול. */
export function isSupported(): boolean {
  return Platform.OS === 'android' && native != null;
}

/**
 * מבקש את הרשאת זיהוי התנועה.
 * זו לא הרשאת מיקום - היא מוצגת להורה כ"פעילות גופנית", ואנחנו מסבירים
 * לו למה אנחנו צריכים אותה במסך שלנו לפני שהיא נשאלת.
 */
export async function requestPermission(): Promise<boolean> {
  if (!isSupported()) return false;

  // ההרשאה נדרשת בזמן ריצה רק מאנדרואיד 10 (API 29) ומעלה.
  if (typeof Platform.Version === 'number' && Platform.Version < 29) return true;

  try {
    const result = await PermissionsAndroid.request(
      'android.permission.ACTIVITY_RECOGNITION' as never
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export async function hasPermission(): Promise<boolean> {
  if (!isSupported()) return false;
  if (typeof Platform.Version === 'number' && Platform.Version < 29) return true;

  try {
    return await PermissionsAndroid.check('android.permission.ACTIVITY_RECOGNITION' as never);
  } catch {
    return false;
  }
}

/** מדליק את המעקב. מחזיר false אם אין הרשאה או שהמודול לא זמין. */
export async function startTracking(): Promise<boolean> {
  if (!isSupported()) return false;
  if (!(await hasPermission())) return false;

  try {
    return await native!.startTracking();
  } catch {
    return false;
  }
}

export async function stopTracking(): Promise<boolean> {
  if (!isSupported()) return false;
  try {
    return await native!.stopTracking();
  } catch {
    return false;
  }
}

export function isTracking(): boolean {
  if (!isSupported()) return false;
  try {
    return native!.isTracking();
  } catch {
    return false;
  }
}

/** האירוע שהמקלט רשם בזמן שהאפליקציה הייתה סגורה, אם היה כזה. */
export function getPendingEvent(): PendingVehicleEvent | null {
  if (!isSupported()) return null;
  try {
    return native!.getPendingEvent();
  } catch {
    return null;
  }
}

/**
 * יומן האבחון של הצד הנייטיב: כל מעבר שגוגל שלחה, כמה זמן אחרי שקרה
 * בפועל, והאם ההתראה נשלחה. שורד סגירה של האפליקציה ואתחול.
 */
export function getHistory(): NativeHistoryEntry[] {
  if (!isSupported()) return [];
  try {
    const parsed = JSON.parse(native!.getHistory());
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearHistory(): void {
  if (!isSupported()) return;
  try {
    native!.clearHistory();
  } catch {
    // לא קריטי.
  }
}

/** לקרוא אחרי שטיפלנו באירוע, כדי שלא יטופל שוב. */
export function clearPendingEvent(): void {
  if (!isSupported()) return;
  try {
    native!.clearPendingEvent();
  } catch {
    // לא קריטי.
  }
}

// ---------- הסלמה לאיש קשר ----------
//
// כל הפונקציות כאן שקטות כשהמודול לא קיים (אייפון, Expo Go): ההסלמה
// היא שכבה נוספת, ואסור שהיעדרה יקריס את שאר האפליקציה.

function safe<T>(fn: () => T, fallback: T): T {
  if (!isSupported()) return fallback;
  try {
    return fn();
  } catch {
    return fallback;
  }
}

/** מסנכרן לצד הנייטיב את איש הקשר והזמנים, כדי שיוכל לפעול בלי JavaScript. */
export function configureEscalation(
  name: string,
  phone: string,
  deadlineMs: number,
  countdownMs: number,
  urgentDelayMs: number,
  ackWindowMs: number
): void {
  safe(
    () => native!.configureEscalation(name, phone, deadlineMs, countdownMs, urgentDelayMs, ackWindowMs),
    undefined
  );
}

/** איש הקשר השני (רשות): מקבל שיחה אם גם אחרי הראשונה אין "ראיתי". ריק = אין. */
export function setSecondContact(name: string, phone: string): void {
  safe(() => native!.setSecondContact(name, phone), undefined);
}

/** "מחק הכל": עוצר אזהרה שרצה, ומוחק את אנשי הקשר, הרכב והיומן מהצד הנייטיב. */
export function eraseAll(): void {
  safe(() => native!.eraseAll(), undefined);
}

/**
 * true כשהצד הנייטיב מתזמן בעצמו את האזעקה (מתוך scheduleEscalation).
 * אז ה-JavaScript לא מתזמן אותה שוב - אחרת היו מצלצלות שתי אזעקות.
 */
export function handlesUrgentAlarm(): boolean {
  return isSupported();
}

/** מתזמן שיחה לאיש הקשר בזמן הנתון, אלא אם ההורה יאשר לפני. */
export function scheduleEscalation(callAtMs: number): void {
  safe(() => native!.scheduleEscalation(callAtMs), undefined);
}

/** ההורה אישר מתוך האפליקציה - מבטלים את הספירה והשיחה. */
export function cancelEscalation(): void {
  safe(() => native!.cancelEscalation(), undefined);
}

/** מתי ההורה לחץ "ראיתי" בהתראה נייטיב, או 0. נמחק אחרי הקריאה. */
export function consumeConfirmation(): number {
  return safe(() => native!.consumeConfirmation(), 0);
}

/** מצב "הילדים לא איתי": עד מתי, ו/או דילוג חד-פעמי על היציאה הבאה. */
export function setSuppression(untilMs: number, nextOnce: boolean): void {
  safe(() => native!.setSuppression(untilMs, nextOnce), undefined);
}

export function consumeSuppressionUsed(): boolean {
  return safe(() => native!.consumeSuppressionUsed(), false);
}

/** מאנדרואיד 14, מסך מלא מעל מסך הנעילה דורש אישור ידני. */
export function canUseFullScreenIntent(): boolean {
  return safe(() => native!.canUseFullScreenIntent(), true);
}

/**
 * האם האפליקציה פטורה מחיסכון הסוללה. true כשהמודול לא קיים (אייפון),
 * כדי לא להציג להורה שם בעיה שאין לה פתרון.
 */
export function isIgnoringBatteryOptimizations(): boolean {
  return safe(() => native!.isIgnoringBatteryOptimizations(), true);
}

/**
 * האם מותר לתזמן מעורר מדויק ("התראות ותזכורות"). true כשהמודול לא קיים.
 * בלי זה האזעקה והשיחה לאיש הקשר עלולות להגיע באיחור.
 */
export function canScheduleExactAlarms(): boolean {
  return safe(() => native!.canScheduleExactAlarms(), true);
}

/**
 * האם האפליקציה מוגבלת ברקע ("מוגבל" בשימוש בסוללה). false כשהמודול לא
 * קיים (אייפון), כדי לא להציג בעיה שאין לה פתרון.
 */
export function isBackgroundRestricted(): boolean {
  return safe(() => native!.isBackgroundRestricted(), false);
}

/**
 * מתי ההורה לחץ "ראיתי" לאחרונה, כולל בהתראה נייטיב כשה-JS לא רץ. 0 אם אף
 * פעם, או כשהמודול לא קיים.
 */
export function getLastAckAt(): number {
  return safe(() => native!.getLastAckAt(), 0);
}

/** מתחת לאחוז הזה, בתחילת נסיעה ובלי מטען, ההורה מקבל התראה עדינה. */
/**
 * פנייה להורה בלשון זכר/נקבה, בשביל ההתראות והקול שהצד הנייטיב מציג לבד.
 * safe: בנייה ישנה של המודול (לפני הפונקציה) לא תקרוס.
 */
export function setAddressForm(form: 'male' | 'female'): void {
  safe(() => native!.setAddressForm(form), undefined);
}

export function setLowBatteryPercent(percent: number): void {
  safe(() => native!.setLowBatteryPercent(percent), undefined);
}

/** מכשירי הבלוטות' המצומדים לטלפון (לבחירת הרכב). ריק בלי הרשאה או באייפון. */
export function getPairedDevices(): CarDevice[] {
  return safe(() => native!.getPairedDevices(), []);
}

/** הרכבים שההורה בחר. ניתוק מהם = יציאה מהרכב, תוך שניות. ראה CarBluetoothReceiver. */
export function setCarDevices(devices: CarDevice[]): void {
  safe(() => native!.setCarDevices(devices), undefined);
}

export function getCarDevices(): CarDevice[] {
  return safe(() => native!.getCarDevices(), []);
}

/**
 * ממתי הרכב נוסע ברצף לפי המיקום (0 = אין ראיה). הצד הנייטיב משתמש בזה כדי
 * לזהות "שיהוק" של גוגל באמצע נסיעה. ראה movementEvidence.ts.
 */
export function setMovementEvidence(movingSince: number, updatedAt: number, requiredMs: number): void {
  safe(() => native!.setMovementEvidence(movingSince, updatedAt, requiredMs), undefined);
}

/**
 * מצלצל את האזעקה האמיתית (בלי שיחה) ומחזיר מה יכול לחסום אותה.
 * null כשהמודול לא קיים (אייפון) - שם הבדיקה נעשית דרך expo-notifications.
 */
export function testAlarm(): AlarmTestResult | null {
  if (!isSupported()) return null;
  return safe(() => native!.testAlarm(), null);
}

/**
 * שפת האפליקציה, שמורה בצד הנייטיב (ההתראות והאזעקה נשלחות משם, בשפה הזו).
 * null כשאין מודול (אייפון, web, בדיקות).
 */
export function getAppLanguage(): string | null {
  if (!isSupported()) return null;
  try {
    return native!.getAppLanguage();
  } catch {
    return null;
  }
}

/** האם ההורה כבר בחר שפה. בלי מודול - null (לא ידוע). */
export function isAppLanguageChosen(): boolean | null {
  if (!isSupported()) return null;
  try {
    return native!.isAppLanguageChosen();
  } catch {
    return null;
  }
}

export function setAppLanguage(language: string): boolean {
  if (!isSupported()) return false;
  try {
    return native!.setAppLanguage(language);
  } catch {
    return false;
  }
}

/** טוען את האפליקציה מחדש (אחרי החלפת שפה). false אם אין מודול. */
export function restartApp(): boolean {
  if (!isSupported()) return false;
  try {
    native!.restartApp();
    return true;
  } catch {
    return false;
  }
}
