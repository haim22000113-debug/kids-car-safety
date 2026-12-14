#!/usr/bin/env node
/**
 * מייצר את src/content/openSourceLicenses.ts - הרשימה שמוצגת במסך
 * "רישיונות קוד פתוח" בהגדרות.
 *
 * למה: רוב הספריות שהאפליקציה בנויה מהן (MIT, BSD, Apache, OFL...) מתירות
 * שימוש חופשי בתנאי אחד - להציג את הודעת זכויות היוצרים ואת נוסח הרישיון.
 *
 * איזה ספריות נכנסות: רק מה שבאמת נמצא בתוך האפליקציה -
 *   1. חבילות שיש להן קוד ב-JS bundle (לפי ה-source map של expo export),
 *   2. חבילות עם קוד נייטיב לאנדרואיד (תיקיית android/ עם build.gradle),
 *   3. ספריות אנדרואיד שלא באות מ-npm (רשימה ידנית למטה).
 * כלי בנייה (babel, metro...) לא נכנסים לאפליקציה ולכן לא ברשימה.
 *
 * הרצה (אחרי שינוי בתלויות):
 *   npx expo export --platform android --source-maps --output-dir /tmp/lic-export
 *   node scripts/generate-licenses.js /tmp/lic-export
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'src/content/openSourceLicenses.ts');

// ספריות אנדרואיד שנכנסות לאפליקציה בלי לעבור דרך npm.
const NATIVE_EXTRAS = [
  {
    name: 'Google Play services (location, activity recognition)',
    license: 'Android SDK License',
    copyright: 'Copyright Google LLC',
  },
  { name: 'AndroidX (Jetpack)', license: 'Apache-2.0', copyright: 'Copyright The Android Open Source Project' },
  { name: 'Kotlin standard library', license: 'Apache-2.0', copyright: 'Copyright JetBrains s.r.o. and Kotlin Programming Language contributors' },
  { name: 'Hermes JavaScript engine', license: 'MIT', copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.' },
];

const LICENSE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'license.md', 'LICENCE', 'LICENCE.md'];
// קבצי רישיון נוספים באותה חבילה (למשל גופן Rubik: הקוד ב-MIT, הגופן עצמו ב-OFL).
const EXTRA_LICENSE_FILES = ['LICENSE_FONT', 'OFL.txt'];

// מאיפה לוקחים את הנוסח המלא של כל רישיון. Apache: מחבילת כלי בנייה - הנוסח זהה בכל מקום.
const TEXT_SOURCES = {
  'Apache-2.0': 'node_modules/xcode/LICENSE',
  'OFL-1.1': 'node_modules/@expo-google-fonts/rubik/LICENSE_FONT',
};

// חבילות של React Native בלי קובץ רישיון משלהן - שייכות לאותו בעלים כמו react-native.
const COPYRIGHT_FALLBACK = [[/^@react-native\//, 'Copyright (c) Meta Platforms, Inc. and affiliates.']];

function findMap(dir) {
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const n of fs.readdirSync(d)) {
      const p = path.join(d, n);
      if (fs.statSync(p).isDirectory()) stack.push(p);
      else if (p.endsWith('.map') && p.includes(`${path.sep}android${path.sep}`)) return p;
    }
  }
  throw new Error(`No android source map under ${dir}`);
}

function packageName(rel) {
  const parts = rel.split('/');
  return parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
}

function bundledPackages(exportDir) {
  const map = JSON.parse(fs.readFileSync(findMap(exportDir), 'utf8'));
  const names = new Set();
  for (const s of map.sources) {
    const i = s.lastIndexOf('node_modules/');
    if (i >= 0) names.add(packageName(s.slice(i + 'node_modules/'.length)));
  }
  return names;
}

function nativePackages() {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const names = new Set();
  for (const [key, info] of Object.entries(lock.packages)) {
    if (!key || info.dev) continue;
    const dir = path.join(ROOT, key);
    if (fs.existsSync(path.join(dir, 'android/build.gradle')) || fs.existsSync(path.join(dir, 'android/build.gradle.kts'))) {
      names.add(packageName(key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length)));
    }
  }
  return names;
}

function readLicenseFile(dir) {
  for (const f of LICENSE_FILES) {
    const p = path.join(dir, f);
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  }
  return null;
}

const COPYRIGHT_RE = /^\s*(copyright\b|\(c\)|©)/i;
// שורות בתוך נוסח הרישיון שמתחילות ב-"Copyright" אבל אינן שם של בעלים
// ("Copyright Holder(s) and the Author(s)...", "COPYRIGHT HOLDER BE LIABLE...").
const NOT_OWNER_RE = /holder|statement|notice|liable|owner|license to|you must|\[yyyy\]|<year>/i;
const isOwnerLine = (l) => COPYRIGHT_RE.test(l) && !NOT_OWNER_RE.test(l);

function describe(name) {
  const dir = path.join(ROOT, 'node_modules', name);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  let license = pkg.license || (Array.isArray(pkg.licenses) ? pkg.licenses.map((l) => l.type || l).join(' OR ') : '');
  if (license && typeof license === 'object') license = license.type;
  const text = readLicenseFile(dir);
  const all = [text, ...EXTRA_LICENSE_FILES.map((f) => path.join(dir, f)).filter(fs.existsSync).map((f) => fs.readFileSync(f, 'utf8'))]
    .filter(Boolean)
    .join('\n');
  let copyright = all
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter(isOwnerLine)
    .map((l) => l.trim())
    .filter((l, i, a) => a.indexOf(l) === i);
  for (const [re, line] of COPYRIGHT_FALLBACK) if (copyright.length === 0 && re.test(name)) copyright = [line];
  if (copyright.length === 0) {
    const author = typeof pkg.author === 'string' ? pkg.author : pkg.author && pkg.author.name;
    if (author) copyright = [`Copyright ${author.replace(/\s*<[^>]*>|\s*\([^)]*\)/g, '').trim()}`];
  }
  return { name, version: pkg.version, license: license || 'See package', copyright: copyright.join('\n'), text };
}

// נוסח מלא לכל סוג רישיון: לוקחים מקובץ רישיון אמיתי ומורידים ממנו את שורות הבעלים
// (הן מוצגות בנפרד לכל ספרייה).
function licenseBody(text) {
  return text
    .split('\n')
    .filter((l) => !isOwnerLine(l))
    .join('\n')
    .replace(/^\s*(The )?MIT License( \(MIT\))?\s*\n/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function licenseIds(license) {
  return license.replace(/[()]/g, '').split(/\s+(?:AND|OR)\s+/).map((s) => s.trim()).filter(Boolean);
}

function main() {
  const exportDir = process.argv[2];
  if (!exportDir) {
    console.error('usage: node scripts/generate-licenses.js <expo export output dir>');
    process.exit(1);
  }
  const names = new Set([...bundledPackages(exportDir), ...nativePackages()]);
  const ownName = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).name;
  names.delete(ownName);

  const packages = [...names]
    .filter((n) => fs.existsSync(path.join(ROOT, 'node_modules', n, 'package.json')))
    .sort((a, b) => a.localeCompare(b))
    .map(describe);

  // נוסח אחד לכל רישיון בודד (MIT, ISC...). "MIT AND OFL-1.1" מוצג עם שני הנוסחים.
  const texts = {};
  for (const [id, file] of Object.entries(TEXT_SOURCES)) texts[id] = licenseBody(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  for (const p of packages) {
    if (!texts[p.license] && /^[\w.-]+$/.test(p.license) && p.text && p.text.length > 200) texts[p.license] = licenseBody(p.text);
  }
  const used = new Set(packages.flatMap((p) => licenseIds(p.license)).concat(NATIVE_EXTRAS.flatMap((e) => licenseIds(e.license))));
  for (const id of Object.keys(texts)) if (!used.has(id)) delete texts[id];

  const entries = [
    ...packages.map(({ name, version, license, copyright }) => ({ name, version, license, copyright })),
    ...NATIVE_EXTRAS.map((e) => ({ version: '', ...e })),
  ];

  const header =
    '// נוצר אוטומטית על ידי scripts/generate-licenses.js - לא לערוך ידנית.\n' +
    '// מוצג במסך "רישיונות קוד פתוח" (app/settings/licenses.tsx).\n\n' +
    'export interface OssPackage {\n  name: string;\n  version: string;\n  license: string;\n  copyright: string;\n}\n\n';
  const body =
    `export const OSS_PACKAGES: OssPackage[] = ${JSON.stringify(entries, null, 2)};\n\n` +
    `export const LICENSE_TEXTS: Record<string, string> = ${JSON.stringify(texts, null, 2)};\n`;
  fs.writeFileSync(OUT, header + body);
  console.log(`wrote ${entries.length} packages, ${Object.keys(texts).length} license texts -> ${path.relative(ROOT, OUT)}`);
}

main();
