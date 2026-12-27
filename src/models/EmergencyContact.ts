export interface EmergencyContact {
  name: string;
  phone: string;
}

/** אותו מספר, גם אם אחד מהם נכתב עם מקפים. */
export function isSamePhone(a: string, b: string): boolean {
  const digits = (phone: string) => phone.replace(/[^0-9]/g, '');
  return digits(a) === digits(b);
}
