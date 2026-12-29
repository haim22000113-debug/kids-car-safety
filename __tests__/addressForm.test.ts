import * as fs from 'fs';
import * as path from 'path';

jest.mock('../src/i18n/language', () => {
  const actual = jest.requireActual('../src/i18n/language');
  return { ...actual, getLanguage: jest.fn(() => 'he') };
});

import { getLanguage } from '../src/i18n/language';
import { t, tg, tgHe, normalizeAddressForm, setAddressFormCache, getAddressForm } from '../src/i18n';
import { alarmSoundFile, firstWarningSoundFile, voiceReminderText } from '../src/content/voiceAlerts';
import { createDefaultUser } from '../src/models';
import { UserStorage } from '../src/storage';

const mockLanguage = getLanguage as jest.Mock;

// משוב בודקים (29.12.2026): פנייה בלשון זכר או נקבה, וקול במקום הסירנה.
describe('פנייה להורה בזכר או בנקבה', () => {
  afterEach(() => {
    setAddressFormCache('male');
    mockLanguage.mockReturnValue('he');
  });

  it('ברירת המחדל היא זכר - בודק ותיק רואה בדיוק את מה שראה', () => {
    expect(normalizeAddressForm(undefined)).toBe('male');
    expect(normalizeAddressForm('something')).toBe('male');
    expect(tg('ראיתי, אני מטפל', 'ראיתי, אני מטפלת')).toBe('ראיתי, אני מטפל');
  });

  it('אחרי בחירה בנקבה - הטקסט בלשון נקבה, עם הערכים', () => {
    setAddressFormCache('female');
    expect(getAddressForm()).toBe('female');
    expect(tg('ראיתי, אני מטפל', 'ראיתי, אני מטפלת')).toBe('ראיתי, אני מטפלת');
    expect(tg('שלח הודעה ל{name}', 'שלחי הודעה ל{name}', { name: 'דנה' })).toBe('שלחי הודעה לדנה');
  });

  it('בשפה אחרת הבחירה לא משנה: התרגום הרגיל', () => {
    mockLanguage.mockReturnValue('en');
    setAddressFormCache('female');
    expect(tg('ראיתי, אני מטפל', 'ראיתי, אני מטפלת')).toBe(t('ראיתי, אני מטפל'));
    expect(t('ראיתי, אני מטפל')).not.toMatch(/[\u0590-\u05FF]/);
    expect(tgHe('אל תשכח', 'אל תשכחי', 'בדקת שכל הילדים יצאו מהרכב?')).toBe(t('בדקת שכל הילדים יצאו מהרכב?'));
  });

  it('קריאת המשתמש מהדיסק מעדכנת את הפנייה בזיכרון (התראות שנבנות ברקע)', async () => {
    await UserStorage.saveUser({ ...createDefaultUser('נועה'), addressForm: 'female' });
    setAddressFormCache('male');
    await UserStorage.getUser();
    expect(getAddressForm()).toBe('female');
  });

  it('הקול והטקסט שלו: תזכורת ושאלה, לפי הפנייה, ולעולם לא "שכחת"', () => {
    expect(voiceReminderText('male')).toBe('אל תשכח את הילדים ברכב! בדקת שכולם יצאו? אם כן, לחץ "ראיתי".');
    expect(voiceReminderText('female')).toBe('אל תשכחי את הילדים ברכב! בדקת שכולם יצאו? אם כן, לחצי "ראיתי".');
    expect(voiceReminderText('male')).not.toMatch(/שכחת/);
    expect(voiceReminderText('female')).not.toMatch(/שכחת/);
    expect(alarmSoundFile('female')).toBe('alarm_voice_female.wav');
    expect(firstWarningSoundFile('male')).toBe('first_voice_male.wav');
  });

  it('בשפה אחרת - הסירנה, ובהתראה הראשונה הצליל הרגיל', () => {
    mockLanguage.mockReturnValue('ru');
    expect(alarmSoundFile('female')).toBe('warning_alarm.wav');
    expect(firstWarningSoundFile('female')).toBeNull();
  });

  it('הטקסטים בהתראות הנייטיב קיימים בשתי הצורות', () => {
    const dir = path.join(
      __dirname,
      '..',
      'modules/vehicle-detection/android/src/main/java/com/kidscarsafety/vehicledetection'
    );
    const texts = fs.readFileSync(path.join(dir, 'NativeTexts.kt'), 'utf8');
    expect(texts).toContain('heF = "ראיתי, אני מטפלת"');
    expect(texts).toContain('heF = "אל תשכחי את הילדים ברכב! בדקת שכולם יצאו? אם כן, לחצי \\"ראיתי\\"."');
    expect(texts).toContain('VehicleDetectionStore.isFemale(context)');
  });
});
