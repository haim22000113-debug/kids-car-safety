import * as fs from 'fs';
import * as path from 'path';
import { t, __catalogs, __setLanguageForTests, Lang, LANGUAGES } from '../src/i18n';
import { timeOfDayGreeting, tripWish, joinHebrewNames, TRIP_WISHES, GREETING_VARIANTS } from '../src/content/greetings';
import { VERDICT_LABELS } from '../src/services/warningFeedback';
import { CREATORS_BY_LANGUAGE } from '../src/content/credits';

/**
 * שפות (בקשת הבעלים 17.12): עברית, אנגלית, רוסית, ערבית.
 *
 * הבדיקות כאן מוודאות שאין טקסט שנשאר בלי תרגום: מי שמוסיף t('...') חדש או
 * משנה טקסט עברי חייב להוסיף אותו גם ל-src/i18n/translations/{en,ru,ar}.ts.
 */

const ROOT = path.join(__dirname, '..');
const HEBREW = /[\u0590-\u05FF]/;
const OTHER_LANGS: Exclude<Lang, 'he'>[] = ['en', 'ru', 'ar'];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const SOURCE_FILES = [...walk(path.join(ROOT, 'app')), ...walk(path.join(ROOT, 'src'))].filter(
  (f) => !f.includes(`${path.sep}i18n${path.sep}`)
);

/** כל המפתחות שמופיעים כ-t('...') בקוד. */
function literalKeys(): string[] {
  // t('...') וגם tg('...') - בה הצורה הזכרית, הראשונה, היא המפתח.
  const re = /\bt[g]?\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g;
  const keys = new Set<string>();
  for (const f of SOURCE_FILES) {
    const src = fs.readFileSync(f, 'utf8');
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) keys.add((m[1] ?? m[2]).replace(/\\(.)/g, '$1'));
  }
  return [...keys];
}

/** מפתחות שמועברים ל-t דרך משתנה (ברכות, איחולים, תשובות המשוב). */
function dynamicKeys(): string[] {
  const keys: string[] = Object.values(VERDICT_LABELS);
  for (const w of TRIP_WISHES) keys.push(w.solo, w.group);
  return keys;
}

afterEach(() => __setLanguageForTests('he'));

describe('i18n', () => {
  it('has a translation for every t() key, in every language', () => {
    const keys = [...literalKeys(), ...dynamicKeys()];
    expect(keys.length).toBeGreaterThan(250);
    const missing: string[] = [];
    for (const lang of OTHER_LANGS) {
      for (const key of keys) {
        if (!(key in __catalogs[lang])) missing.push(`${lang}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('keeps the same {placeholders} in every translation', () => {
    const bad: string[] = [];
    for (const lang of OTHER_LANGS) {
      for (const [he, text] of Object.entries(__catalogs[lang])) {
        const want = (he.match(/\{\w+\}/g) ?? []).sort().join();
        const got = (text.match(/\{\w+\}/g) ?? []).sort().join();
        if (want !== got) bad.push(`${lang}: ${he}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('has no Hebrew left inside translations', () => {
    for (const lang of OTHER_LANGS) {
      for (const text of Object.values(__catalogs[lang])) expect(text).not.toMatch(HEBREW);
    }
  });

  it('never claims a child was forgotten, in any language', () => {
    // הכלל של המוצר: שואלים "בדקת?", לעולם לא "שכחת ילד".
    const forbidden = [/forg[oe]t\w* (a|your|the) (child|kid)/i, /забыл\w* (ребён|ребен|дет)/i, /نسيت (طفل|الطفل|أطفال)/];
    for (const lang of OTHER_LANGS) {
      for (const text of Object.values(__catalogs[lang])) {
        for (const re of forbidden) expect(text).not.toMatch(re);
      }
    }
  });

  it('substitutes values and falls back to Hebrew for an unknown key', () => {
    __setLanguageForTests('en');
    expect(t('התקשר ל{name}', { name: 'Dana' })).toBe('Call Dana');
    expect(t('טקסט שאין לו תרגום')).toBe('טקסט שאין לו תרגום');
    __setLanguageForTests('he');
    expect(t('התקשר ל{name}', { name: 'דנה' })).toBe('התקשר לדנה');
  });

  it('greets in every language, with a different wording per variant', () => {
    for (const lang of OTHER_LANGS) {
      __setLanguageForTests(lang);
      for (const hour of [7, 13, 17, 20, 2]) {
        const at = new Date(2026, 9, 15, hour, 30);
        const options = new Set(Array.from({ length: GREETING_VARIANTS }, (_, v) => timeOfDayGreeting(at, v)));
        expect(options.size).toBe(GREETING_VARIANTS);
        for (const g of options) expect(g).not.toMatch(HEBREW);
      }
      for (let i = 0; i < TRIP_WISHES.length; i++) expect(tripWish(i, ['Dana'])).not.toMatch(HEBREW);
    }
  });

  it('joins names with the right word for "and"', () => {
    __setLanguageForTests('en');
    expect(joinHebrewNames(['Dana', 'Yoav', 'Noa'])).toBe('Dana, Yoav and Noa');
    __setLanguageForTests('ru');
    expect(joinHebrewNames(['Дана', 'Йоав'])).toBe('Дана и Йоав');
  });

  it('lists four languages, each named in itself, with the right direction', () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(['he', 'en', 'ru', 'ar']);
    expect(LANGUAGES.filter((l) => l.rtl).map((l) => l.code)).toEqual(['he', 'ar']);
    expect(CREATORS_BY_LANGUAGE.en).toBe('Haim ben Shimon and Aron Shushan');
  });

  it('has no untranslated Hebrew in screen text or props', () => {
    // טקסט JSX גלוי (>טקסט<) או prop בגרשיים (title="טקסט") בעברית = טקסט שלא עבר דרך t.
    // מסך האבחון (לבעלים בלבד) ומסך בחירת השפה (כותרת בארבע שפות) - בכוונה.
    const screens = SOURCE_FILES.filter(
      (f) => f.endsWith('.tsx') && !/[\\/](debug|language)\.tsx$/.test(f)
    );
    const found: string[] = [];
    for (const f of screens) {
      fs.readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // הערה
          if (/>[^<>{}]*[\u0590-\u05FF][^<>{}]*</.test(line) || /=\s*"[^"]*[\u0590-\u05FF]/.test(line)) {
            found.push(`${path.relative(ROOT, f)}:${i + 1}`);
          }
        });
    }
    expect(found).toEqual([]);
  });

  it('has every native (Kotlin) text in the translated table, not hard-coded', () => {
    const dir = path.join(ROOT, 'modules/vehicle-detection/android/src/main/java/com/kidscarsafety/vehicledetection');
    const found: string[] = [];
    for (const name of fs.readdirSync(dir)) {
      if (name === 'NativeTexts.kt') continue;
      fs.readFileSync(path.join(dir, name), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const code = line.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, '');
          if (/^\s*(\*|\/\*)/.test(code)) return; // שורת הערה
          // רישום ליומן האבחון (לבעלים, בעברית בכוונה) - appendHistory.
          if (/appendHistory/.test(code)) return;
          if (/"[^"]*[\u0590-\u05FF][^"]*"/.test(code)) found.push(`${name}:${i + 1}`);
        });
    }
    expect(found).toEqual([]);

    const table = fs.readFileSync(path.join(dir, 'NativeTexts.kt'), 'utf8');
    const entries = table.match(/"\w+" to tr\(/g) ?? [];
    expect(entries.length).toBeGreaterThan(25);
    // tr(he, en, ru, ar) בלי ברירות מחדל: מהדר Kotlin לא יבנה שורה שחסרה לה שפה.
    expect(table).toMatch(/private fun tr\(he: String, en: String, ru: String, ar: String(?:, heF: String\? = null)?\)/);
  });
});
