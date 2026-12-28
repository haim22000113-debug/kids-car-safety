/**
 * בדיקת שטח 9.12: אחרי הפעלת הטלפון לא נרשם אף מיקום שעות, בזמן שמעקב המיקום
 * "פעיל". חשד: כישלון אחד בטעינת המנוע נשמר לתמיד, וכל ריצה של משימת המיקום
 * חיכתה להבטחה שכבר נכשלה. כאן נועלים שכישלון אחד לא נשאר.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn() } }));

const mockCancelEscalation = jest.fn();
const mockScheduleEscalation = jest.fn();
let mockLastAckAt = 0;
let mockPending: { type: string; at: number; enteredAt: number } | null = null;
jest.mock('../modules/vehicle-detection', () => ({
  getSubscription: () => ({ status: 'NOT_SOLD', locked: false, graceUntil: 0 }),
  getLastAckAt: () => mockLastAckAt,
  cancelEscalation: () => mockCancelEscalation(),
  configureEscalation: jest.fn(),
  setSecondContact: jest.fn(),
  setLowBatteryPercent: jest.fn(),
  scheduleEscalation: (at: number) => mockScheduleEscalation(at),
  setSuppression: jest.fn(),
  consumeSuppressionUsed: () => false,
  consumeConfirmation: () => 0,
  getPendingEvent: () => mockPending,
  clearPendingEvent: () => {
    mockPending = null;
  },
  handlesUrgentAlarm: () => true,
  startTracking: async () => false,
  stopTracking: async () => true,
  isSupported: () => true,
}));

const mockCancelWarningLadder = jest.fn(async (_ids: string[] | undefined) => {});
const mockScheduleWarningLadder = jest.fn(async (..._args: unknown[]) => [] as string[]);
jest.mock('../src/notifications/notificationService', () => ({
  scheduleWarningLadder: (...args: unknown[]) => mockScheduleWarningLadder(...args),
  cancelWarningLadder: (ids: string[] | undefined) => mockCancelWarningLadder(ids),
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

describe('טעינת המנוע אחרי כישלון', () => {
  beforeEach(async () => {
    jest.resetModules();
    await AsyncStorage.clear();
  });

  it('כישלון אחד לא נשמר: הקריאה הבאה מנסה שוב ומצליחה', async () => {
    const tripStateService = require('../src/services/tripStateService');
    const hydrate = jest
      .spyOn(tripStateService, 'hydrate')
      .mockRejectedValueOnce(new Error('disk not ready'));
    const protectionService = require('../src/services/protectionService');

    await expect(protectionService.ensureEngineReady()).rejects.toThrow('disk not ready');
    // נותנים ל-catch הפנימי לרוץ.
    await Promise.resolve();
    await expect(protectionService.ensureEngineReady()).resolves.toBeUndefined();
    expect(hydrate).toHaveBeenCalledTimes(2);
  });

  it('אחרי הצלחה לא טוענים שוב', async () => {
    const tripStateService = require('../src/services/tripStateService');
    const hydrate = jest.spyOn(tripStateService, 'hydrate');
    const protectionService = require('../src/services/protectionService');
    await protectionService.ensureEngineReady();
    await protectionService.ensureEngineReady();
    expect(hydrate).toHaveBeenCalledTimes(1);
  });
});
