import { StorageKeys } from './storageKeys';
import { getItem, setItem, removeItem } from './StorageService';
import { User } from '../models';
import { setAddressFormCache } from '../content/addressForm';

/**
 * כל קריאה ושמירה של המשתמש מעדכנת גם את הפנייה (זכר/נקבה) שבזיכרון,
 * כדי שהתראות שנבנות ברקע ייצאו בנוסח הנכון בלי קריאה נוספת לדיסק.
 */
export async function getUser(): Promise<User | null> {
  const user = await getItem<User>(StorageKeys.USER);
  if (user) setAddressFormCache(user.addressForm);
  return user;
}

export async function saveUser(user: User): Promise<boolean> {
  setAddressFormCache(user.addressForm);
  return setItem<User>(StorageKeys.USER, user);
}

export async function updateUser(patch: Partial<User>): Promise<User | null> {
  const current = await getUser();
  if (!current) return null;
  const updated: User = { ...current, ...patch };
  await saveUser(updated);
  return updated;
}

/** מחיקת כל נתוני המשתמש (Settings -> מחיקת חשבון / איפוס נתונים, סעיף 19). */
export async function clearUser(): Promise<void> {
  await removeItem(StorageKeys.USER);
}
