import { describeSamples } from '../src/services/tripDetection';
import { GeoPoint } from '../src/models/TripState';

/**
 * בדיקת שטח (16.12, תחנת דלק): היומן לא הראה אם דגימות המיקום הגיעו ומה הן
 * הראו. הסיכום נכנס ליומן האבחון - ולכן אסור שיהיו בו קואורדינטות.
 */
const base = { latitude: 32.0853, longitude: 34.7818 };
const at = (seconds: number, metersNorth: number, accuracy = 20): GeoPoint => ({
  latitude: base.latitude + metersNorth / 111_320,
  longitude: base.longitude,
  accuracy,
  timestamp: 1_000_000 + seconds * 1000,
});

describe('describeSamples', () => {
  it('סופר דגימות מאז הרגע, אמינות, גיל ומהירות', () => {
    const samples = [at(0, 0), at(45, 0), at(90, 500), at(135, 1000, 500)];
    const text = describeSamples(samples, 1_000_000 + 30_000, 1_000_000 + 150_000);
    expect(text).toContain('דגימות: 3 (אמינות 2)');
    expect(text).toContain("אחרונה לפני 15 שנ'");
    expect(text).toContain("דיוק 500 מ'");
    expect(text).toContain('מהירות מרבית 40 קמ"ש');
  });

  it('בלי תזוזה ברורה - מהירות לא ידועה', () => {
    const text = describeSamples([at(0, 0), at(45, 5)], 0, 1_000_000 + 50_000);
    expect(text).toContain('מהירות: לא ידועה');
  });

  it('אין ביומן קואורדינטות', () => {
    const text = describeSamples([at(0, 0), at(45, 500)], 0, 1_000_000 + 50_000);
    expect(text).not.toMatch(/32\.|34\./);
  });

  it('בלי דגימות בכלל - לא נופל', () => {
    expect(describeSamples([], 0, 0)).toContain('דגימות: 0');
  });
});
