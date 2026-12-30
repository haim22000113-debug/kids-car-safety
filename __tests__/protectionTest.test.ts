jest.mock('../modules/vehicle-detection', () => ({}));
jest.mock('../src/services/locationService', () => ({}));
jest.mock('../src/notifications/notificationService', () => ({}));
import { buildTestReport, TestInput } from '../src/services/protectionTest';

const allGood: TestInput = {
  alarm: { notificationsEnabled: true, channelBlocked: false, dndOn: false, alarmVolumeBefore: 6, alarmVolumeMax: 7 },
  alarmSent: true,
  notifications: true,
  locationBackground: true,
  motionSupported: true,
  motion: true,
  battery: true,
  exactAlarm: true,
  protectionOn: true,
  hasContact: true,
};

describe('בדוק את ההגנה', () => {
  it('הכל תקין - האזעקה צלצלה וההגנה מוכנה', () => {
    const report = buildTestReport(allGood);
    expect(report.every((i) => i.ok)).toBe(true);
    expect(report.map((i) => i.text).join(' ')).toContain('ההגנה מוכנה');
  });

  it('התראות חסומות - בעיה ראשונה, עם הפניה להגדרות', () => {
    const report = buildTestReport({ ...allGood, notifications: false, alarmSent: false });
    expect(report[0]).toMatchObject({ ok: false, action: 'notificationSettings' });
  });

  it('קטגוריית האזעקה כבויה - מזוהה גם כשההתראות הכלליות מותרות', () => {
    const report = buildTestReport({
      ...allGood,
      alarm: { ...allGood.alarm!, channelBlocked: true },
      alarmSent: false,
    });
    expect(report.some((i) => !i.ok && i.text.includes('אזעקה ושיחה'))).toBe(true);
  });

  it('עוצמה על אפס ו"נא לא להפריע" - שתי אזהרות', () => {
    const report = buildTestReport({
      ...allGood,
      alarm: { ...allGood.alarm!, alarmVolumeBefore: 0, dndOn: true },
    });
    expect(report.filter((i) => !i.ok)).toHaveLength(2);
  });

  it('הרשאות חסרות מפנות למסך ההרשאות', () => {
    const report = buildTestReport({ ...allGood, motion: false, battery: false });
    const bad = report.filter((i) => !i.ok);
    expect(bad).toHaveLength(2);
    expect(bad.every((i) => i.action === 'permissions')).toBe(true);
  });

  // בדיקת שטח בסמסונג נוט 20 (30.12.2026): אזהרות באיחור.
  it('אפליקציה "מוגבלת" ברקע - בעיה, עם הפניה להגדרות האפליקציה', () => {
    const report = buildTestReport({ ...allGood, backgroundRestricted: true });
    expect(report.some((i) => !i.ok && i.action === 'appSettings')).toBe(true);
  });

  it('בסמסונג - תמיד תזכורת לרשימת השינה, בלי לקלקל "הכל תקין"', () => {
    const report = buildTestReport({ ...allGood, samsung: true });
    expect(report.every((i) => i.ok)).toBe(true);
    expect(report.some((i) => i.action === 'samsungBattery')).toBe(true);
    expect(buildTestReport(allGood).some((i) => i.action === 'samsungBattery')).toBe(false);
  });
});
