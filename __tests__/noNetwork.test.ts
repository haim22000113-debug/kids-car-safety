/**
 * פרטיות: האפליקציה לא פונה לרשת (מדיניות הפרטיות וטופס "אבטחת נתונים" ב-Play
 * אומרים "לא אוספת ולא משתפת"). 9.12: נמצא ש-expo-updates היה מוגדר עם כתובת
 * שרת, ובכל פתיחה בדק עדכונים מול השרת של Expo - פנייה לרשת שאף אחד לא התכוון
 * אליה. עכשיו כבוי, והבדיקה נועלת את זה.
 */
import appJson from '../app.json';
import * as fs from 'fs';
import * as path from 'path';

describe('האפליקציה לא פונה לרשת', () => {
  it('עדכונים מרחוק (expo-updates) כבויים', () => {
    expect(appJson.expo.updates.enabled).toBe(false);
    expect(appJson.expo.updates.checkAutomatically).toBe('NEVER');
  });

  it('אין fetch / XMLHttpRequest / axios בקוד האפליקציה', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const p = path.join(dir, name);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name)) files.push(p);
      }
    };
    walk(path.join(__dirname, '..', 'src'));
    walk(path.join(__dirname, '..', 'app'));
    const offenders = files.filter((f) => /\bfetch\(|XMLHttpRequest|from 'axios'/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
