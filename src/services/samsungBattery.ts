import { Linking } from 'react-native';
import * as IntentLauncher from 'expo-intent-launcher';

/**
 * פותח את מסך הסוללה של סמסונג ("טיפול בסוללה ובמכשיר ← סוללה"), שבו
 * נמצאות "הגבלות שימוש ברקע": אפליקציות במצב שינה, במצב שינה עמוקה,
 * ו"אפליקציות שלעולם לא יעברו למצב שינה".
 *
 * בדיקת שטח בסמסונג נוט 20 (30.12.2026): אזהרות שהגיעו באיחור או בכלל לא.
 * סמסונג מרדימה אפליקציה שלא נפתחה כמה ימים, ואין API שמראה את זה, ולכן
 * לפחות מקצרים להורה את הדרך למסך הנכון.
 *
 * שם המסך שונה בין גרסאות One UI, ולכן מנסים כמה, ובסוף נופלים להגדרות
 * האפליקציה (שם "סוללה" ← "ללא הגבלה").
 */
const SAMSUNG_BATTERY_SCREENS: { packageName: string; className: string }[] = [
  { packageName: 'com.samsung.android.lool', className: 'com.samsung.android.sm.battery.ui.BatteryActivity' },
  { packageName: 'com.samsung.android.lool', className: 'com.samsung.android.sm.ui.battery.BatteryActivity' },
  { packageName: 'com.samsung.android.sm', className: 'com.samsung.android.sm.ui.battery.BatteryActivity' },
];

export async function openSamsungBatterySettings(): Promise<void> {
  for (const screen of SAMSUNG_BATTERY_SCREENS) {
    try {
      await IntentLauncher.startActivityAsync('android.intent.action.MAIN', screen);
      return;
    } catch {
      // הגרסה הזו של One UI קוראת למסך אחרת - מנסים את הבא.
    }
  }
  await Linking.openSettings();
}
