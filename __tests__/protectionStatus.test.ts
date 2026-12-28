import { getProtectionStatus, ProtectionParts } from '../src/services/protectionStatus';

/**
 * הכרטיס במסך הבית: ירוק רק כשהכל באמת פועל.
 *
 * באג (27.12): הורה שחסם התראות ראה "ההגנה האוטומטית פעילה" בירוק.
 */
const all: ProtectionParts = {
  turnedOff: false,
  notifications: true,
  location: true,
  background: true,
  motionSupported: true,
  motion: true,
};

describe('מצב ההגנה במסך הבית', () => {
  it('הכל פועל - ירוק', () => {
    expect(getProtectionStatus(all)).toEqual({ level: 'on', missing: [] });
  });

  it('אף שילוב שחסר בו משהו לא מקבל ירוק', () => {
    const keys = ['notifications', 'location', 'background', 'motion'] as const;
    for (let bits = 0; bits < 15; bits++) {
      const parts = { ...all };
      keys.forEach((k, i) => (parts[k] = !!(bits & (1 << i))));
      const status = getProtectionStatus(parts);
      expect(status.level).not.toBe('on');
      expect(status.missing.length).toBeGreaterThan(0);
    }
  });

  it('התראות חסומות - חלקי, וזה הדבר הראשון שמוצג', () => {
    expect(getProtectionStatus({ ...all, notifications: false, motion: false })).toEqual({
      level: 'partial',
      missing: ['notifications', 'motion'],
    });
  });

  it('שום זיהוי לא פועל - לא פעילה', () => {
    expect(getProtectionStatus({ ...all, location: false, motion: false }).level).toBe('inactive');
  });

  it('אייפון: אין זיהוי תנועה, וזה לא נחשב חסר', () => {
    expect(getProtectionStatus({ ...all, motionSupported: false, motion: false }).level).toBe('on');
  });

  it('ההורה כיבה בהגדרות - כבויה, בלי תלונות', () => {
    expect(getProtectionStatus({ ...all, turnedOff: true, notifications: false })).toEqual({ level: 'off', missing: [] });
  });

  it('אין מנוי - כבויה, לפני כל דבר אחר', () => {
    expect(getProtectionStatus({ ...all, locked: true })).toEqual({ level: 'locked', missing: [] });
    expect(getProtectionStatus({ ...all, locked: true, turnedOff: true, notifications: false }).level).toBe('locked');
  });
});
