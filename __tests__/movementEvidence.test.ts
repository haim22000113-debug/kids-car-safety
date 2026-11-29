import { movingSince } from '../src/services/movementEvidence';
import { makeTrack, makeStationary, pointNorthOf, ORIGIN } from '../src/services/mockLocation';

const T0 = 1_000_000_000_000;
const MIN = 60_000;

describe('נסיעה רציפה לפי מיקום (לשיהוק של גוגל)', () => {
  it('נסיעה רציפה של 15 דקות - הרצף מתחיל בדגימה הראשונה', () => {
    const track = makeTrack({ startAt: T0, count: 21, intervalSeconds: 45, speedMps: 15 });
    const now = track[track.length - 1].timestamp + 10_000;
    expect(movingSince(track, now)).toBe(T0);
  });

  it('עצירה של דקה באמצע (כמו החלפת רכב) שוברת את הרצף', () => {
    const before = makeTrack({ startAt: T0, count: 10, intervalSeconds: 45, speedMps: 15 });
    const stopAt = before[before.length - 1];
    const stop = makeStationary({ startAt: stopAt.timestamp + 45_000, count: 2, intervalSeconds: 45, origin: stopAt });
    const afterStart = stop[stop.length - 1].timestamp + 45_000;
    const after = makeTrack({ startAt: afterStart, count: 6, intervalSeconds: 45, speedMps: 15, origin: stop[stop.length - 1] });
    const all = [...before, ...stop, ...after];
    const now = after[after.length - 1].timestamp + 5_000;
    const since = movingSince(all, now)!;
    expect(since).toBeGreaterThanOrEqual(afterStart);
    expect(now - since).toBeLessThan(10 * MIN);
  });

  it('דגימה אחת איטית (רמזור קצר) - גם היא שוברת את הרצף. בספק: עצירה', () => {
    const track = makeTrack({ startAt: T0, count: 21, intervalSeconds: 45, speedMps: 15 });
    track[15] = { ...track[15], speed: 0.5 };
    const now = track[20].timestamp + 5_000;
    expect(movingSince(track, now)).toBe(track[16].timestamp);
  });

  it('פער ארוך בין דגימות (לא יודעים מה קרה) שובר את הרצף', () => {
    const a = makeTrack({ startAt: T0, count: 10, intervalSeconds: 45, speedMps: 15 });
    const b = makeTrack({ startAt: a[9].timestamp + 3 * MIN, count: 5, intervalSeconds: 45, speedMps: 15, origin: pointNorthOf(ORIGIN, 9000) });
    const now = b[4].timestamp + 5_000;
    expect(movingSince([...a, ...b], now)).toBe(b[0].timestamp);
  });

  it('דגימות לא מדויקות לא נחשבות ראיה לתנועה', () => {
    const track = makeTrack({ startAt: T0, count: 21, intervalSeconds: 45, speedMps: 15, accuracy: 200 });
    expect(movingSince(track, track[20].timestamp + 5_000)).toBeNull();
  });

  it('אין דגימה עדכנית - אין ראיה', () => {
    const track = makeTrack({ startAt: T0, count: 21, intervalSeconds: 45, speedMps: 15 });
    expect(movingSince(track, track[20].timestamp + 5 * MIN)).toBeNull();
    expect(movingSince([], T0)).toBeNull();
  });

  it('רכב עומד - אין ראיה לנסיעה', () => {
    const still = makeStationary({ startAt: T0, count: 20, intervalSeconds: 45 });
    expect(movingSince(still, still[19].timestamp + 5_000)).toBeNull();
  });
});
