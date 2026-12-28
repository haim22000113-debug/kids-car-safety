/**
 * "מחק הכל" (27.12): נמחקו רק המשתמש והנסיעות. הצד הנייטיב המשיך לזהות
 * נסיעות עם העותק שלו של איש הקשר, והיה יכול להתקשר לאדם שכבר נמחק.
 */
import { createDefaultUser } from '../src/models';
import { StorageKeys } from '../src/storage/storageKeys';

// jest.resetModules() יוצר עותק חדש של האחסון המדומה. טוענים אותו מחדש לפני כל בדיקה,
// אחרת הבדיקה כותבת לעותק ישן והאפליקציה מוחקת מהחדש - וזה נראה כאילו המחיקה נכשלה.
let AsyncStorage: (typeof import('@react-native-async-storage/async-storage'))['default'];

const mockOrder: string[] = [];
let mockStopTracking: () => Promise<boolean> = async () => true;
jest.mock('../modules/vehicle-detection', () => ({
  getSubscription: () => ({ status: 'NOT_SOLD', locked: false, graceUntil: 0 }),
  isSupported: () => true,
  eraseAll: () => mockOrder.push('eraseNative'),
  stopTracking: () => {
    mockOrder.push('stopMotion');
    return mockStopTracking();
  },
  cancelEscalation: () => mockOrder.push('cancelEscalation'),
}));
jest.mock('../src/services/locationService', () => ({
  onSample: () => () => {},
  stopTracking: async () => {
    mockOrder.push('stopLocation');
  },
  clearSamples: () => mockOrder.push('clearSamples'),
}));
jest.mock('../src/services/geofenceService', () => ({ removeVehicleGeofence: async () => {} }));
jest.mock('../src/notifications/notificationService', () => ({
  cancelAllNotifications: async () => {
    mockOrder.push('cancelNotifications');
  },
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

async function fillStorage() {
  const { UserStorage } = require('../src/storage');
  await UserStorage.saveUser({
    ...createDefaultUser('חיים'),
    emergencyContact: { name: 'דנה', phone: '0501111111' },
    secondContact: { name: 'יוסי', phone: '0502222222' },
  });
  for (const key of Object.values(StorageKeys)) {
    if (key !== StorageKeys.USER) await AsyncStorage.setItem(key, JSON.stringify([1]));
  }
  // המידע באמת נשמר במקום שממנו האפליקציה מוחקת, אחרת הבדיקות למטה לא בודקות כלום.
  for (const key of Object.values(StorageKeys)) {
    expect(await AsyncStorage.getItem(key)).not.toBeNull();
  }
}

describe('מחק הכל', () => {
  beforeEach(async () => {
    jest.resetModules();
    const storage = require('@react-native-async-storage/async-storage');
    AsyncStorage = storage.default ?? storage;
    mockOrder.length = 0;
    mockStopTracking = async () => true;
    await AsyncStorage.clear();
    await fillStorage();
  });

  it('לא נשאר כלום חוץ מהאישור של תנאי השימוש', async () => {
    await require('../src/services/eraseData').eraseAllData();
    const left: string[] = [];
    for (const key of Object.values(StorageKeys)) {
      if ((await AsyncStorage.getItem(key)) !== null) left.push(key);
    }
    // מפתח האבחון הוא סימון ישן בלי מידע אישי; נמחק בכל כניסה להגדרות.
    expect(left.filter((k) => k !== StorageKeys.DIAGNOSTICS_UNLOCKED)).toEqual([StorageKeys.DISCLAIMER]);
  });

  it('הצד הנייטיב נמחק ראשון, וגם ההגנה נכבית', async () => {
    await require('../src/services/eraseData').eraseAllData();
    expect(mockOrder[0]).toBe('eraseNative');
    expect(mockOrder).toContain('stopLocation');
    expect(mockOrder).toContain('stopMotion');
    expect(mockOrder).toContain('cancelNotifications');
  });

  it('גם אם הכיבוי נכשל - המידע נמחק', async () => {
    mockStopTracking = async () => {
      throw new Error('google');
    };
    await require('../src/services/eraseData').eraseAllData();
    expect(await AsyncStorage.getItem(StorageKeys.USER)).toBeNull();
    expect(await AsyncStorage.getItem(StorageKeys.TRIPS)).toBeNull();
    expect(await AsyncStorage.getItem(StorageKeys.EVENT_LOG)).toBeNull();
  });
});
