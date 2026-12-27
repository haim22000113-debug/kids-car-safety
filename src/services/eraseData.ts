import { StorageKeys, TripStateStorage, TripStorage, UserStorage, removeItem } from '../storage';
import { cancelAllNotifications } from '../notifications/notificationService';
import * as vehicleDetection from '../../modules/vehicle-detection';
import * as locationService from './locationService';
import * as protectionService from './protectionService';
import { clearEvents } from './eventLog';

/** גוגל אמורה לענות מיד. אם לא - לא משאירים את ההורה תקוע על מסך ההגדרות. */
const STOP_TIMEOUT_MS = 5_000;

/**
 * "מחק הכל" בהגדרות: מוחק את כל המידע, משני הצדדים, ומכבה את ההגנה.
 *
 * באג שנמצא בבדיקת קוד (27.12): נמחקו רק המשתמש והנסיעות. הצד הנייטיב שומר
 * עותק משלו של איש הקשר והמשיך לזהות נסיעות - ולכן האפליקציה הייתה יכולה
 * להתקשר לאדם שההורה כבר מחק.
 *
 * הסדר חשוב: קודם הצד הנייטיב (מיידי, ומאותו רגע הוא לא מתריע ולא מתקשר), אחר
 * כך המידע, ורק בסוף כיבוי המעקב - שתלוי בתשובה של גוגל ויכול להתעכב.
 *
 * נשארים בכוונה: האישור של תנאי השימוש (ראה storageKeys) והשפה שנבחרה.
 */
export async function eraseAllData(): Promise<void> {
  vehicleDetection.eraseAll();

  await UserStorage.clearUser();
  await TripStorage.clearAllTrips();
  await cancelAllNotifications();

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    // כישלון בכיבוי לא עוצר את המחיקה. הצד הנייטיב ממילא מתעלם מהודעות של גוגל.
    protectionService.stopProtection().catch(() => {}),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, STOP_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);

  // אחרי הכיבוי: הוא עצמו כותב מצב ויומן.
  locationService.clearSamples();
  await TripStateStorage.clear();
  await TripStateStorage.clearWarningIds();
  await removeItem(StorageKeys.LAST_WARNING_AT);
  await removeItem(StorageKeys.WARNING_FEEDBACK_AT);
  await removeItem(StorageKeys.LAST_LOCATION_AT);
  await removeItem(StorageKeys.LOCATION_OPTIONS_VERSION);
  clearEvents();
}
