/**
 * איש קשר שני (27.12): השיחה הייתה סוף השרשרת, ואם איש הקשר לא ענה לא קרה
 * יותר כלום. ההמשך עצמו (אזעקה חוזרת, שיחה שנייה) רץ בצד הנייטיב; כאן נבדק
 * מה שה-JS מסנכרן אליו, כי שם אין דרך לדעת שהמידע ישן או כפול.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as fs from 'fs';
import * as path from 'path';
import { createDefaultUser, isSamePhone, EmergencyContact } from '../src/models';

const mockSecond = jest.fn();
jest.mock('../modules/vehicle-detection', () => ({
  getSubscription: () => ({ status: 'NOT_SOLD', locked: false, graceUntil: 0 }),
  isSupported: () => true,
  configureEscalation: jest.fn(),
  setSecondContact: (name: string, phone: string) => mockSecond(name, phone),
  setLowBatteryPercent: jest.fn(),
  setSuppression: jest.fn(),
  consumeSuppressionUsed: () => false,
}));
jest.mock('../src/services/locationService', () => ({ onSample: () => () => {} }));
jest.mock('../src/notifications/notificationService', () => ({}));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

const dana: EmergencyContact = { name: 'דנה', phone: '0501111111' };
const yossi: EmergencyContact = { name: 'יוסי', phone: '0502222222' };

async function sync(emergencyContact?: EmergencyContact, secondContact?: EmergencyContact) {
  const { UserStorage } = require('../src/storage');
  await UserStorage.saveUser({ ...createDefaultUser('חיים'), emergencyContact, secondContact });
  await require('../src/services/protectionService').syncNativeConfig();
}

describe('איש קשר שני', () => {
  beforeEach(async () => {
    mockSecond.mockClear();
    await AsyncStorage.clear();
  });

  it('נשלח לצד הנייטיב', async () => {
    await sync(dana, yossi);
    expect(mockSecond).toHaveBeenLastCalledWith('יוסי', '0502222222');
  });

  it('הוסר או לא הוגדר - הצד הנייטיב מתרוקן, ולא ממשיך להתקשר אליו', async () => {
    await sync(dana, undefined);
    expect(mockSecond).toHaveBeenLastCalledWith('', '');
  });

  it('אותו מספר כמו הראשון, גם עם מקפים - לא מתקשרים פעמיים', async () => {
    await sync(dana, { name: 'דנה בעבודה', phone: '050-111-1111' });
    expect(mockSecond).toHaveBeenLastCalledWith('', '');
    expect(isSamePhone('050-1111111', '0501111111')).toBe(true);
  });

  it('ההסבר על הרשאת החיוג מזכיר שגם האפליקציה מתקשרת לבד', () => {
    const src = fs.readFileSync(path.join(__dirname, '../src/services/callService.ts'), 'utf8');
    const shown = src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    expect(shown).toContain('באופן אוטומטי');
    expect(shown).not.toContain('לעולם לא מתקשרת');
  });
});
