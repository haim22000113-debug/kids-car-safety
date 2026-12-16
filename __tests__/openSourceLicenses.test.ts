import { LICENSE_TEXTS, OSS_PACKAGES } from '../src/content/openSourceLicenses';

const pkg = require('../package.json');

// הרשימה במסך "רישיונות קוד פתוח" נוצרת מ-scripts/generate-licenses.js.
// הבדיקה נכשלת כשמוסיפים תלות חדשה ושוכחים להריץ אותו מחדש.
describe('open source licenses screen data', () => {
  const names = new Set(OSS_PACKAGES.map((p) => p.name));

  it('lists every runtime dependency', () => {
    // לא נכנסים לאפליקציה באנדרואיד: react-dom משמש רק לתצוגת web (צילומי החנות),
    // expo-build-properties רץ רק בזמן הבנייה (מפעיל את R8).
    const notShipped = ['react-dom', 'expo-build-properties'];
    const missing = Object.keys(pkg.dependencies).filter((d) => !notShipped.includes(d) && !names.has(d));
    expect(missing).toEqual([]);
  });

  it('has a license and an owner for every entry', () => {
    for (const p of OSS_PACKAGES) {
      expect(p.license).toBeTruthy();
      expect(p.copyright).toBeTruthy();
    }
  });

  it('has the full text of every license used (except the Android SDK terms, shown as a link)', () => {
    const ids = new Set(
      OSS_PACKAGES.flatMap((p) => p.license.replace(/[()]/g, '').split(/\s+(?:AND|OR)\s+/))
    );
    ids.delete('Android SDK License');
    for (const id of ids) expect(LICENSE_TEXTS[id]?.length).toBeGreaterThan(200);
  });
});
