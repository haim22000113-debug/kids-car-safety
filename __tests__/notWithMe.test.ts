/**
 * באגים שנמצאו בבדיקת קוד (21.12.2026):
 *
 * 1. "הילדים לא איתי" לא נכבתה בעצמה. "להיום" המשיכה להשתיק גם למחרת,
 *    כל עוד ההורה לא פתח את מסך הבית, ו"לנסיעה הבאה" השתיקה כל נסיעה
 *    אוטומטית שאחריה (באייפון - לתמיד).
 * 2. אחרי אזהרה מושתקת המכונה נשארה במצב אזהרה, עברה להסלמה, ובזמן הזה
 *    התעלמה מכל נסיעה חדשה.
 * 3. יציאה מרכב בלי כניסה ידועה: הצד הנייטיב התריע ותזמן שיחה, וה-JS
 *    התעלם - מסך בית רגוע בזמן שהשיחה בדרך.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TripState, INITIAL_SNAPSHOT } from '../src/models/TripState';
import { createDefaultUser, ChildrenNotWithMeState } from '../src/models';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn() } }));

const mockCancelEscalation = jest.fn();
const mockScheduleEscalation = jest.fn();
const mockSetSuppression = jest.fn();
let mockPending: { type: string; at: number; enteredAt: number } | null = null;
let mockSuppressionUsed = false;
jest.mock('../modules/vehicle-detection', () => ({
  getSubscription: () => ({ status: 'NOT_SOLD', locked: false, graceUntil: 0 }),
  getLastAckAt: () => 0,
  cancelEscalation: () => mockCancelEscalation(),
  configureEscalation: jest.fn(),
  setSecondContact: jest.fn(),
  setLowBatteryPercent: jest.fn(),
  scheduleEscalation: (at: number) => mockScheduleEscalation(at),
  setSuppression: (until: number, once: boolean) => mockSetSuppression(until, once),
  consumeSuppressionUsed: () => {
    const used = mockSuppressionUsed;
    mockSuppressionUsed = false;
    return used;
  },
  consumeConfirmation: () => 0,
  getPendingEvent: () => mockPending,
  clearPendingEvent: () => {
    mockPending = null;
  },
  handlesUrgentAlarm: () => true,
  isSupported: () => true,
  isTracking: () => false,
  getHistory: () => [],
  startTracking: async () => false,
  stopTracking: async () => true,
}));

const mockScheduleWarningLadder = jest.fn(async (..._args: unknown[]) => ['gentle-1'] as string[]);
jest.mock('../src/notifications/notificationService', () => ({
  scheduleWarningLadder: (...args: unknown[]) => mockScheduleWarningLadder(...args),
  cancelWarningLadder: jest.fn(async () => {}),
  cancelReminders: jest.fn(async () => {}),
}));

jest.mock('../src/services/locationService', () => ({
  onSample: () => () => {},
  getLastSample: () => undefined,
  startTracking: async () => false,
  stopTracking: async () => {},
}));

jest.mock('../src/services/geofenceService', () => ({
  createVehicleGeofence: jest.fn(async () => true),
  removeVehicleGeofence: jest.fn(async () => {}),
}));

const HOUR = 3_600_000;
/** מהזיהוי ועד השיחה: 0 + 60 + 120 + 60 שניות. ראה config. */
const CALL_DEADLINE_MS = 240_000;

async function saveUserWith(childrenNotWithMe: ChildrenNotWithMeState) {
  const { UserStorage } = require('../src/storage');
  const user = createDefaultUser('חיים');
  await UserStorage.saveUser({ ...user, settings: { ...user.settings, childrenNotWithMe } });
}

async function currentNotWithMe(): Promise<ChildrenNotWithMeState> {
  const { UserStorage } = require('../src/storage');
  return (await UserStorage.getUser()).settings.childrenNotWithMe;
}

/** נסיעה שהמזהה לפי מיקום כבר מכיר, באמצע. */
async function saveActiveTrip(startedAt: number) {
  const { TripStateStorage } = require('../src/storage');
  await TripStateStorage.save({
    ...INITIAL_SNAPSHOT,
    state: TripState.ACTIVE,
    stateSince: startedAt,
    tripStartedAt: startedAt,
  });
}

describe('"הילדים לא איתי" - פג תוקף ולא נתקע', () => {
  beforeEach(async () => {
    jest.resetModules();
    mockPush.mockClear();
    mockCancelEscalation.mockClear();
    mockScheduleEscalation.mockClear();
    mockSetSuppression.mockClear();
    mockScheduleWarningLadder.mockClear();
    mockPending = null;
    mockSuppressionUsed = false;
    await AsyncStorage.clear();
  });

  afterEach(() => {
    require('../src/services/tripStateService').stopEngine();
  });

  it('"להיום" מאתמול לא משתיק נסיעה של היום, וההגדרה נכבית', async () => {
    const now = Date.now();
    // 30 שעות אחורה הן תמיד יום אחר בלוח השנה.
    await saveUserWith({ active: true, scope: 'day', setAt: new Date(now - 30 * HOUR).toISOString() });
    await saveActiveTrip(now - 15 * 60_000);

    const protectionService = require('../src/services/protectionService');
    const tripStateService = require('../src/services/tripStateService');
    await protectionService.ensureEngineReady();
    await tripStateService.onVehicleExit(undefined, now);

    expect(tripStateService.getSnapshot().state).toBe(TripState.WARNING);
    expect(mockScheduleWarningLadder).toHaveBeenCalled();
    expect(await currentNotWithMe()).toEqual({ active: false, scope: null });
    // וגם הצד הנייטיב כבר לא משתיק.
    expect(mockSetSuppression).toHaveBeenLastCalledWith(0, false);
  });

  it('"להיום" של היום משתיק - והמכונה לא נתקעת במצב אזהרה', async () => {
    const now = Date.now();
    await saveUserWith({ active: true, scope: 'day', setAt: new Date(now).toISOString() });
    await saveActiveTrip(now - 15 * 60_000);

    const protectionService = require('../src/services/protectionService');
    const tripStateService = require('../src/services/tripStateService');
    await protectionService.ensureEngineReady();
    await tripStateService.onVehicleExit(undefined, now);

    expect(mockScheduleWarningLadder).not.toHaveBeenCalled();
    expect(mockScheduleEscalation).not.toHaveBeenCalled();
    expect(tripStateService.needsAttention()).toBe(false);
    // השתקה ב-JS לעולם לא מבטלת אזעקה או שיחה שהצד הנייטיב תזמן.
    expect(mockCancelEscalation).not.toHaveBeenCalled();
    // נשאר בתוקף עד סוף היום.
    expect((await currentNotWithMe()).active).toBe(true);

    // נסיעה חדשה מזוהה כרגיל - קודם המכונה הייתה מתעלמת ממנה.
    await tripStateService.onVehicleEnter(now + 3 * HOUR);
    expect(tripStateService.getSnapshot().state).toBe(TripState.ACTIVE);
  });

  it('"לנסיעה הבאה" משתיק נסיעה אחת בלבד', async () => {
    const now = Date.now();
    await saveUserWith({ active: true, scope: 'trip', setAt: new Date(now - HOUR).toISOString() });
    await saveActiveTrip(now - 15 * 60_000);

    const protectionService = require('../src/services/protectionService');
    const tripStateService = require('../src/services/tripStateService');
    await protectionService.ensureEngineReady();

    // הנסיעה הראשונה - בלי אזהרה.
    await tripStateService.onVehicleExit(undefined, now);
    expect(mockScheduleWarningLadder).not.toHaveBeenCalled();
    expect(await currentNotWithMe()).toEqual({ active: false, scope: null });

    // הנסיעה שאחריה - מתריעים.
    await tripStateService.onVehicleEnter(now + HOUR);
    await tripStateService.onVehicleExit(undefined, now + HOUR + 20 * 60_000);
    expect(tripStateService.getSnapshot().state).toBe(TripState.WARNING);
    expect(mockScheduleWarningLadder).toHaveBeenCalled();
  });

  it('"לנסיעה הבאה" שהצד הנייטיב כבר ניצל - מתריעים, ולא מבטלים את השרשרת הנייטיב', async () => {
    const now = Date.now();
    await saveUserWith({ active: true, scope: 'trip', setAt: new Date(now - 3 * HOUR).toISOString() });
    await saveActiveTrip(now - 15 * 60_000);
    // הנייטיב דילג על יציאה בנסיעה קודמת, וה-JS עוד לא שמע על זה.
    mockSuppressionUsed = true;

    const protectionService = require('../src/services/protectionService');
    const tripStateService = require('../src/services/tripStateService');
    await protectionService.ensureEngineReady();
    await tripStateService.onVehicleExit(undefined, now);

    expect(tripStateService.getSnapshot().state).toBe(TripState.WARNING);
    expect(mockScheduleEscalation).toHaveBeenCalled();
    expect(mockCancelEscalation).not.toHaveBeenCalled();
    expect((await currentNotWithMe()).active).toBe(false);
  });

  it('עליית האפליקציה ביום חדש לא משתיקה את הצד הנייטיב לכל היום', async () => {
    await saveUserWith({
      active: true,
      scope: 'day',
      setAt: new Date(Date.now() - 30 * HOUR).toISOString(),
    });

    const protectionService = require('../src/services/protectionService');
    await protectionService.syncNativeConfig();

    expect(mockSetSuppression).toHaveBeenLastCalledWith(0, false);
    expect((await currentNotWithMe()).active).toBe(false);
  });
});

describe('יציאה מרכב שגוגל לא ראתה בה כניסה', () => {
  beforeEach(async () => {
    jest.resetModules();
    mockPush.mockClear();
    mockScheduleEscalation.mockClear();
    mockScheduleWarningLadder.mockClear();
    mockPending = null;
    await AsyncStorage.clear();
  });

  afterEach(() => {
    require('../src/services/tripStateService').stopEngine();
  });

  it('האפליקציה מראה את האזהרה שהצד הנייטיב כבר שלח, ולא מסך בית רגוע', async () => {
    const now = Date.now();
    // enteredAt = 0: הכניסה לא נקלטה. הצד הנייטיב בכל זאת התריע ותזמן שיחה.
    mockPending = { type: 'EXIT_VEHICLE', at: now - 10_000, enteredAt: 0 };

    const protectionService = require('../src/services/protectionService');
    const tripStateService = require('../src/services/tripStateService');
    await protectionService.restoreAfterRestart();

    expect(tripStateService.getSnapshot().state).toBe(TripState.WARNING);
    expect(tripStateService.needsAttention()).toBe(true);
    expect(mockPush).toHaveBeenCalledWith('/warning');
    // אותו מועד שיחה כמו בצד הנייטיב - לא שרשרת שנייה.
    expect(mockScheduleEscalation).toHaveBeenCalledWith(now - 10_000 + CALL_DEADLINE_MS);
    // את ההתראה העדינה והאזעקה הצד הנייטיב כבר מטפל - אין כפילות.
    expect(mockScheduleWarningLadder).not.toHaveBeenCalled();
  });

  it('יציאה ישנה בלי כניסה ידועה לא פותחת מסך אזהרה', async () => {
    const now = Date.now();
    mockPending = { type: 'EXIT_VEHICLE', at: now - 2 * 3_600_000, enteredAt: 0 };

    const protectionService = require('../src/services/protectionService');
    const tripStateService = require('../src/services/tripStateService');
    await protectionService.restoreAfterRestart();

    expect(tripStateService.needsAttention()).toBe(false);
    expect(mockPush).not.toHaveBeenCalledWith('/warning');
    expect(mockPending).toBeNull();
  });
});
