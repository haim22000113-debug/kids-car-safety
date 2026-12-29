import { UserStorage } from '../storage';
import { AddressForm, setAddressFormCache } from '../content/addressForm';
import { registerWarningCategory } from '../notifications/notificationService';
import { syncNativeConfig } from './protectionService';

/**
 * שינוי הפנייה (זכר/נקבה) מההגדרות או מהשאלה החד-פעמית במסך הבית.
 *
 * חל מיד, כולל האזעקה הבאה: שומרים על המשתמש, מעדכנים את הכיתוב של כפתור
 * "ראיתי" בהתראות, ומסנכרנים לצד הנייטיב (שם נבחר קובץ הקול).
 */
export async function changeAddressForm(form: AddressForm): Promise<void> {
  setAddressFormCache(form);
  await UserStorage.updateUser({ addressForm: form });
  await registerWarningCategory(form);
  await syncNativeConfig();
}
