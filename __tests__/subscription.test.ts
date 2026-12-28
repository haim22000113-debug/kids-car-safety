/**
 * המנוי (החלטת הבעלים 28.12: חודש חינם ואז מנוי, לכל האפליקציה).
 *
 * הכלל שאסור לשבור: ההגנה לא נכבית באמצע נסיעה או אזהרה, ולא בלי שהמנוי באמת
 * נגמר. הכללים עצמם ב-SubscriptionRules.kt; כאן - מה שהמסכים וה-JavaScript עושים.
 */
let mockState = { status: 'ACTIVE', locked: false, graceUntil: 0 };
let mockAnswer = { ...mockState };
const mockStartMotion = jest.fn(async () => true);
const mockStopMotion = jest.fn(async () => true);
const mockStartLocation = jest.fn(async () => true);
const mockStopLocation = jest.fn(async () => {});
const mockCancelEscalation = jest.fn();
const mockRefresh = jest.fn(async (_busy: boolean) => {
  mockState = { ...mockAnswer };
  return mockState;
});
jest.mock('../modules/vehicle-detection', () => ({
  getSubscription: () => mockState,
  refreshSubscription: (busy: boolean) => mockRefresh(busy),
  isSupported: () => true,
  isTracking: () => true,
  hasPermission: async () => true,
  startTracking: () => mockStartMotion(),
  stopTracking: () => mockStopMotion(),
  cancelEscalation: () => mockCancelEscalation(),
  configureEscalation: jest.fn(),
  setSecondContact: jest.fn(),
  setLowBatteryPercent: jest.fn(),
  setSuppression: jest.fn(),
  consumeSuppressionUsed: () => false,
  getHistory: () => [],
}));
jest.mock('../src/services/locationService', () => ({
  onSample: () => () => {},
  startTracking: () => mockStartLocation(),
  stopTracking: () => mockStopLocation(),
}));
jest.mock('../src/notifications/notificationService', () => ({}));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as fs from 'fs';
import * as path from 'path';
import { TripState } from '../src/models/TripState';

const set = (status: string, locked = false, graceUntil = 0) => {
  mockState = { status, locked, graceUntil };
  mockAnswer = { ...mockState };
};

describe('ההגנה והמנוי', () => {
  let protection: typeof import('../src/services/protectionService');
  let machine: typeof import('../src/services/tripStateService');

  beforeEach(async () => {
    jest.resetModules();
    for (const m of [mockStartMotion, mockStopMotion, mockStartLocation, mockStopLocation, mockCancelEscalation, mockRefresh]) {
      m.mockClear();
    }
    await AsyncStorage.clear();
    const { UserStorage } = require('../src/storage');
    await UserStorage.saveUser({
      id: 'u',
      name: 'חיים',
      children: [],
      settings: { autoProtectionEnabled: true, childrenNotWithMe: { active: false, scope: null } },
    });
    protection = require('../src/services/protectionService');
    machine = require('../src/services/tripStateService');
  });
  afterEach(() => machine.stopEngine());

  const inState = (state: string) =>
    machine.forceSnapshot({ ...machine.getSnapshot(), state: state as TripState, stateSince: Date.now() });

  it('פועלת כשיש מנוי, כשהמנוי לא הוגדר, כשבוטל ועוד לא נגמר, ובימי החסד', async () => {
    for (const status of ['ACTIVE', 'NOT_SOLD', 'ENDING']) {
      set(status);
      expect(await protection.startProtection()).toEqual({ location: true, motion: true });
    }
    set('NONE', false, Date.now() + 1000);
    expect(await protection.startProtection()).toEqual({ location: true, motion: true });
  });

  it('אין מנוי ונעול - לא נדלקת, מכל אחת מהדרכים', async () => {
    set('NONE', true);
    expect(await protection.startProtection()).toEqual({ location: false, motion: false });
    await protection.ensureProtectionRunning();
    expect(mockStartLocation).not.toHaveBeenCalled();
    expect(mockStartMotion).not.toHaveBeenCalled();
    expect(mockStopLocation).toHaveBeenCalled();
  });

  it('באמצע נסיעה או אזהרה - לא נוגעים בכלום, גם אם נעול', async () => {
    set('NONE', true);
    for (const state of [TripState.POSSIBLE_TRIP, TripState.ACTIVE, TripState.STOPPED, TripState.GRACE_PERIOD, TripState.LEFT_VEHICLE_AREA, TripState.WARNING, TripState.ESCALATION]) {
      inState(state);
      expect(await protection.applySubscriptionLock()).toBe(false);
    }
    expect(mockStopLocation).not.toHaveBeenCalled();
    inState(TripState.CONFIRMED_SAFE);
    expect(await protection.applySubscriptionLock()).toBe(true);
    expect(mockStopLocation).toHaveBeenCalledTimes(1);
  });

  it('הנעילה לא מבטלת אזעקה או שיחה, ולא מכבה את הבחירה של ההורה', async () => {
    set('NONE', true);
    await protection.startProtection();
    expect(mockCancelEscalation).not.toHaveBeenCalled();
    // stopTracking בנייטיב מסמן "ההורה לא רוצה הגנה" - ואז היא לא הייתה חוזרת אחרי תשלום.
    expect(mockStopMotion).not.toHaveBeenCalled();
  });

  it('אחרי תשלום ההגנה חוזרת', async () => {
    set('NONE', true);
    await protection.ensureProtectionRunning();
    set('ACTIVE');
    await protection.ensureProtectionRunning();
    expect(mockStartLocation).toHaveBeenCalledTimes(1);
  });

  it('התקנה חדשה: שואלים את גוגל לפני שמדליקים', async () => {
    set('UNKNOWN');
    mockAnswer = { status: 'NONE', locked: true, graceUntil: 0 };
    expect(await protection.startProtection()).toEqual({ location: false, motion: false });
  });

  it('התקנה חדשה בלי אינטרנט: מדליקים', async () => {
    set('UNKNOWN');
    expect(await protection.startProtection()).toEqual({ location: true, motion: true });
  });

  it('אומרים לצד הנייטיב אם ההורה באמצע נסיעה', async () => {
    const subscription = require('../src/services/subscription');
    inState(TripState.ACTIVE);
    await subscription.refresh();
    inState(TripState.IDLE);
    await subscription.refresh();
    expect(mockRefresh.mock.calls.map((c) => c[0])).toEqual([true, false]);
  });
});

describe('מסך המנוי', () => {
  const { planTexts, plansSummary, sortPlans, yearlySaving, planName, priceText, parsePeriod, graceDateText, isSold } = require('../src/services/subscription');
  const { __setLanguageForTests } = require('../src/i18n');
  afterEach(() => __setLanguageForTests('he'));

  it('חודש חינם ואז מחיר לחודש', () => {
    expect(planTexts({ price: '19.90 ₪', period: 'P1M', trial: 'P1M' })).toEqual({
      headline: 'חודש ראשון בחינם',
      terms: 'אחר כך 19.90 ₪ בחודש. התשלום מתחיל לבד בסוף התקופה החינמית ומתחדש, עד שמבטלים.',
      button: 'התחל חודש חינם',
    });
  });

  it('מי שכבר ניצל את החודש החינמי לא רואה הבטחה לחינם', () => {
    const texts = planTexts({ price: '19.90 ₪', period: 'P1M', trial: '' });
    expect(texts.headline).toBe('19.90 ₪ בחודש');
    expect(Object.values(texts).join(' ')).not.toMatch(/חינם|חינמי/);
  });

  it('ניסיון שנקבע בימים או בשבועות מוצג בדיוק, לא כ"חודש"', () => {
    expect(planTexts({ price: 'x', period: 'P1M', trial: 'P30D' }).headline).toBe('מתחילים בחינם: 30 ימים');
    expect(planTexts({ price: 'x', period: 'P1M', trial: 'P4W2D' }).headline).toBe('מתחילים בחינם: 30 ימים');
    expect(planTexts({ price: 'x', period: 'P1Y', trial: 'P1M' }).terms).toContain('x בשנה');
  });

  const month = { id: 'monthly', price: '29.90 ₪', amount: 29.9, period: 'P1M', trial: 'P1M' };
  const year = { id: 'yearly', price: '200 ₪', amount: 200, period: 'P1Y', trial: 'P1M' };

  it('שני מסלולים (החלטת הבעלים 28.12: 29.90 לחודש, 200 לשנה), החודשי ראשון', () => {
    expect(sortPlans([year, month]).map((p: { id: string }) => p.id)).toEqual(['monthly', 'yearly']);
    expect([month, year].map(planName)).toEqual(['חודשי', 'שנתי']);
    expect([month, year].map(priceText)).toEqual(['29.90 ₪ בחודש', '200 ₪ בשנה']);
    expect(planTexts(year).terms).toContain('אחר כך 200 ₪ בשנה');
  });

  it('החיסכון מחושב מהמחירים האמיתיים, מעוגל למטה, ולא מוצג כשאין', () => {
    expect(yearlySaving([month, year])).toBe(44);
    expect(yearlySaving([month])).toBeNull();
    expect(yearlySaving([month, { ...year, amount: 358.8 }])).toBeNull();
    expect(yearlySaving([month, { ...year, amount: 400 }])).toBeNull();
    expect(yearlySaving([{ ...month, amount: 0 }, year])).toBeNull();
  });

  it('מסך הפתיחה: שני המחירים, וחודש חינם רק אם הוא בשני המסלולים', () => {
    expect(plansSummary([year, month])).toBe(
      'חודש ראשון בחינם. אחר כך 29.90 ₪ בחודש או 200 ₪ בשנה. התשלום מתחיל לבד בסוף התקופה החינמית ומתחדש, עד שמבטלים.'
    );
    expect(plansSummary([month, { ...year, trial: '' }])).toBe('29.90 ₪ בחודש או 200 ₪ בשנה. התשלום מתחדש לבד, עד שמבטלים.');
    expect(plansSummary([year])).toContain('200 ₪ בשנה');
    expect(plansSummary([])).toBeNull();
  });

  it('תקופות', () => {
    expect(parsePeriod('P1M')).toEqual({ unit: 'month', count: 1 });
    expect(parsePeriod('P2W')).toEqual({ unit: 'day', count: 14 });
    expect(parsePeriod('P1Y')).toEqual({ unit: 'year', count: 1 });
    expect(parsePeriod('P1M3D')).toBeNull();
    expect(parsePeriod('P')).toBeNull();
    expect(parsePeriod('')).toBeNull();
  });

  it('התנאים כתובים בכל שפה, עם המחיר', () => {
    for (const lang of ['en', 'ru', 'ar']) {
      __setLanguageForTests(lang);
      const texts = planTexts({ price: '$5', period: 'P1M', trial: 'P1M' });
      expect(texts.terms).toContain('$5');
      expect(Object.values(texts).join(' ')).not.toMatch(/[\u0590-\u05FF]/);
    }
  });

  it('תאריך כיבוי שכבר עבר לא מוצג', () => {
    const now = new Date(2026, 11, 28, 12).getTime();
    expect(graceDateText(new Date(2026, 11, 31).getTime(), now)).toContain('31');
    expect(graceDateText(new Date(2026, 11, 20).getTime(), now)).toContain('29');
  });

  it('כל עוד המנוי לא הוגדר, לא מזכירים אותו', () => {
    expect(isSold({ status: 'NOT_SOLD', locked: false, graceUntil: 0 })).toBe(false);
    expect(isSold({ status: 'UNKNOWN', locked: false, graceUntil: 0 })).toBe(false);
    expect(isSold({ status: 'NONE', locked: true, graceUntil: 0 })).toBe(true);
  });

  it('מזהה המוצר זהה בכל מקום', () => {
    const { MANAGE_SUBSCRIPTION_URL } = require('../src/services/subscription');
    const kt = fs.readFileSync(
      path.join(__dirname, '../modules/vehicle-detection/android/src/main/java/com/kidscarsafety/vehicledetection/Subscription.kt'),
      'utf8'
    );
    const id = /PRODUCT_ID = "(\w+)"/.exec(kt)![1];
    expect(MANAGE_SUBSCRIPTION_URL).toContain(`sku=${id}&`);
  });
});

describe('מספרי ההתראות בצד הנייטיב', () => {
  it('כל מספר שייך למקום אחד - אחרת התראה אחת מוחקת אחרת, אולי את האזעקה', () => {
    const dir = path.join(__dirname, '../modules/vehicle-detection/android/src/main/java/com/kidscarsafety/vehicledetection');
    const source = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
    for (const pattern of [/const val \w*NOTIFICATION_ID = (\d+)/g, /const val RC_\w+ = (\d+)/g]) {
      const numbers = [...source.matchAll(pattern)].map((m) => m[1]);
      expect(numbers.length).toBeGreaterThan(5);
      expect(new Set(numbers).size).toBe(numbers.length);
    }
  });
});
