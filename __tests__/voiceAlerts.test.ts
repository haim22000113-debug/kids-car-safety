import * as fs from 'fs';
import * as path from 'path';
import {
  VOICE_ALERT_FILES,
  allAlertSoundFiles,
  alarmSoundFile,
  firstWarningSoundFile,
} from '../src/content/voiceAlerts';

/**
 * קובץ צליל שחסר, או שלא רשום ב-app.json, לא מגיע לאפליקציה - ואז ערוץ
 * האזעקה מצלצל בשקט. זה בדיוק מה שאסור שיקרה במוצר הזה.
 */
const root = path.join(__dirname, '..');

function wavSeconds(file: string): number {
  const buf = fs.readFileSync(file);
  // WAV פשוט: קצב דגימה ב-24, ביטים לדגימה ב-34, ערוצים ב-22.
  const channels = buf.readUInt16LE(22);
  const rate = buf.readUInt32LE(24);
  const bits = buf.readUInt16LE(34);
  let offset = 12;
  while (offset < buf.length - 8) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'data') return size / (rate * channels * (bits / 8));
    offset += 8 + size;
  }
  return 0;
}

describe('קובצי הקול של האזהרות', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const plugin = appJson.expo.plugins.find(
    (p: unknown) => Array.isArray(p) && p[0] === 'expo-notifications'
  ) as [string, { sounds: string[] }];

  it.each(allAlertSoundFiles())('%s קיים ורשום ב-app.json', (file) => {
    expect(fs.existsSync(path.join(root, 'assets', file))).toBe(true);
    expect(plugin[1].sounds).toContain(`./assets/${file}`);
  });

  const firstFiles: string[] = Object.values(VOICE_ALERT_FILES.first);
  const longFiles = allAlertSoundFiles().filter((f) => !firstFiles.includes(f));

  it.each(longFiles)('%s באורך 10-14 שניות (באייפון עד 30)', (file) => {
    const seconds = wavSeconds(path.join(root, 'assets', file));
    expect(seconds).toBeGreaterThanOrEqual(10);
    expect(seconds).toBeLessThanOrEqual(14);
  });

  // ההתראה הראשונה: הקול פעם אחת, לא 12 שניות של אזעקה.
  it.each(firstFiles)('%s קצר: עד 9 שניות', (file) => {
    const seconds = wavSeconds(path.join(root, 'assets', file));
    expect(seconds).toBeGreaterThan(0.3);
    expect(seconds).toBeLessThanOrEqual(9);
  });

  it('גם בהתראה הראשונה קובץ לכל פנייה', () => {
    expect(firstWarningSoundFile('male')).not.toBe(firstWarningSoundFile('female'));
  });

  it('שמות הקבצים תקינים כמשאבי אנדרואיד (אותיות קטנות, ספרות, קו תחתון)', () => {
    for (const file of allAlertSoundFiles()) {
      expect(file.replace(/\.wav$/, '')).toMatch(/^[a-z0-9_]+$/);
    }
  });

  it('לכל פנייה קובץ משלה', () => {
    expect(alarmSoundFile('male')).not.toBe(alarmSoundFile('female'));
  });

  it('הקוד הנייטיב משתמש באותם שמות קבצים', () => {
    const dir = path.join(root, 'modules/vehicle-detection/android/src/main/java/com/kidscarsafety/vehicledetection');
    const kotlin = fs.readFileSync(path.join(dir, 'VoiceAlerts.kt'), 'utf8');
    // VoiceAlerts.kt מחבר שם בסיס + _male / _female.
    for (const [kind, byForm] of Object.entries(VOICE_ALERT_FILES)) {
      expect(kotlin).toContain(`"${kind}_voice"`);
      expect(byForm.male).toBe(`${kind}_voice_male.wav`);
      expect(byForm.female).toBe(`${kind}_voice_female.wav`);
    }
    expect(kotlin).toContain('"_male"');
    expect(kotlin).toContain('"_female"');
    // הגיבוי כשקובץ חסר: הסירנה.
    expect(kotlin).toContain('"warning_alarm"');
  });

  it('שירות האזעקה, הגיבוי ומסך הספירה מנגנים דרך VoiceAlerts', () => {
    const dir = path.join(root, 'modules/vehicle-detection/android/src/main/java/com/kidscarsafety/vehicledetection');
    const read = (f: string) => fs.readFileSync(path.join(dir, f), 'utf8');
    expect(read('AlarmService.kt')).toContain('VoiceAlerts.alarm(');
    expect(read('FallbackAlarmSound.kt')).toContain('VoiceAlerts.alarm(');
    expect(read('CountdownActivity.kt')).toContain('VoiceAlerts.countdown(');
    expect(read('VehicleTransitionReceiver.kt')).toContain('VoiceAlerts.firstWarning(');
  });
});
