import * as fs from 'fs';
import * as path from 'path';
import {
  PARENT_TEXTS,
  g,
  t,
  normalizeAddressForm,
  setAddressFormCache,
  getAddressForm,
} from '../src/content/addressForm';
import { createDefaultUser } from '../src/models';
import { UserStorage } from '../src/storage';

// משוב בודקים (29.12.2026): פנייה בלשון זכר או נקבה.
describe('פנייה להורה בזכר או בנקבה', () => {
  afterEach(() => setAddressFormCache('male'));

  it('לכל טקסט משותף יש שתי צורות שונות', () => {
    for (const [key, entry] of Object.entries(PARENT_TEXTS)) {
      expect({ key, male: entry.male.length > 0 }).toEqual({ key, male: true });
      expect({ key, female: entry.female.length > 0 }).toEqual({ key, female: true });
      expect({ key, different: (entry.male as string) !== (entry.female as string) }).toEqual({ key, different: true });
    }
  });

  it('ברירת המחדל היא זכר - בודק ותיק רואה בדיוק את מה שראה', () => {
    expect(normalizeAddressForm(undefined)).toBe('male');
    expect(normalizeAddressForm('something')).toBe('male');
    expect(t('ackButton')).toBe('ראיתי, אני מטפל');
  });

  it('אחרי בחירה בנקבה - כל הטקסטים בלשון נקבה', () => {
    setAddressFormCache('female');
    expect(getAddressForm()).toBe('female');
    expect(t('ackButton')).toBe('ראיתי, אני מטפלת');
    expect(g('לחץ', 'לחצי')).toBe('לחצי');
  });

  it('קריאת המשתמש מהדיסק מעדכנת את הפנייה בזיכרון (התראות שנבנות ברקע)', async () => {
    await UserStorage.saveUser({ ...createDefaultUser('נועה'), addressForm: 'female' });
    setAddressFormCache('male');
    await UserStorage.getUser();
    expect(getAddressForm()).toBe('female');
  });

  it('נוסח האזעקה לעולם לא טוען שיש ילד ברכב', () => {
    for (const entry of Object.values(PARENT_TEXTS)) {
      expect(entry.male).not.toMatch(/שכחת/);
      expect(entry.female).not.toMatch(/שכחת/);
    }
  });

  it('הטקסטים בהתראות הנייטיב קיימים בשתי הצורות', () => {
    const dir = path.join(
      __dirname,
      '..',
      'modules/vehicle-detection/android/src/main/java/com/kidscarsafety/vehicledetection'
    );
    const kotlin = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.kt'))
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
      .join('\n');
    // הכפתור "ראיתי, אני מטפל" כתוב רק בפונקציה שמחזירה את שתי הצורות.
    const hardcodedAck = kotlin
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .filter((l) => l.includes('"ראיתי, אני מטפל"') && !l.includes('מטפלת'));
    expect(hardcodedAck).toEqual([]);
    expect(kotlin).toContain('לחצי \\"ראיתי\\"');
  });
});
