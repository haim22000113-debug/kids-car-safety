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
    expect(seconds).toBeGreaterThan(0.5);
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
    const kotlin = ['EscalationScheduler.kt', 'CountdownActivity.kt', 'VehicleTransitionReceiver.kt']
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
      .join('\n');
    for (const byForm of Object.values(VOICE_ALERT_FILES)) {
      for (const file of Object.values(byForm)) {
        expect(kotlin).toContain(`"${file.replace(/\.wav$/, '')}"`);
      }
    }
    // הגיבוי כשקובץ חסר: הסירנה.
    expect(kotlin).toContain('"warning_alarm"');
  });
});
