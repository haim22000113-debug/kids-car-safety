import * as fs from 'fs';
import * as path from 'path';
import { config } from '../src/config';

/**
 * בדיקת שטח (16.12, תחנת דלק): "ראיתי" על אזהרת שווא מהמיקום השתיק יציאה
 * אמיתית 17 דקות אחר כך. ההחלטה נעשית בקוד ה-Kotlin (isTripAcknowledged),
 * שאין לו בדיקות יחידה כאן - לכן הבדיקה קוראת את המקור ונועלת את התיקון.
 */
const DIR = path.join(
  __dirname,
  '../modules/vehicle-detection/android/src/main/java/com/kidscarsafety/vehicledetection'
);
const read = (name: string) => fs.readFileSync(path.join(DIR, name), 'utf8');

describe('"ראיתי" מכסה רק את העצירה שעליה הוזהר', () => {
  const store = read('VehicleDetectionStore.kt');

  it('הקבוע בנייטיב זהה ל-config.ts', () => {
    const m = store.match(/ACK_SAME_STOP_MS\s*=\s*(\d+)\s*\*\s*60_000L/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(config.ACK_SAME_STOP_MINUTES);
  });

  it('החלון קצר מחלון האישור הכללי', () => {
    expect(config.ACK_SAME_STOP_MINUTES).toBeLessThan(config.ACK_COVERS_TRIP_MINUTES);
    expect(config.ACK_SAME_STOP_MINUTES).toBeGreaterThanOrEqual(5);
  });

  it('יציאה מאוחרת מהאזהרה לא נחשבת "כבר אושרה"', () => {
    expect(store).toMatch(/exitAt - alertAt > ACK_SAME_STOP_MS\) return false/);
  });

  it('יציאה מגוגל נבדקת לפי זמן ההתרחשות שלה', () => {
    expect(read('VehicleTransitionReceiver.kt')).toContain(
      'isTripAcknowledged(context, nowMs, happenedAt)'
    );
  });

  it('אזהרה מה-JS נבדקת לפי רגע האזהרה, לא לפי עכשיו', () => {
    expect(read('EscalationScheduler.kt')).toContain('isTripAcknowledged(context, now, exitAtForAck)');
  });
});
