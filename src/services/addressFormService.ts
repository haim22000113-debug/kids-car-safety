import { UserStorage } from '../storage';
import { User } from '../models';
import { AddressForm, setAddressFormCache } from '../i18n/addressForm';
import { registerWarningCategory } from '../notifications/notificationService';
import { syncNativeConfig } from './protectionService';

/**
 * שינוי הפנייה (זכר/נקבה) מההגדרה הראשונית, מההגדרות או מהשאלה החד-פעמית
 * במסך הבית.
 *
 * חל מיד, כולל האזעקה הבאה: שומרים על המשתמש, מעדכנים את הכיתוב של כפתור
 * "ראיתי" בהתראות, ומסנכרנים לצד הנייטיב (שם נבחרים הטקסטים וקובץ הקול).
 */
export async function changeAddressForm(form: AddressForm): Promise<User | null> {
  setAddressFormCache(form);
  const updated = await UserStorage.updateUser({ addressForm: form });
  await registerWarningCategory(form);
  await syncNativeConfig();
  return updated;
}
