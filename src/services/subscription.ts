import * as vehicleDetection from '../../modules/vehicle-detection';
import type { SubscriptionOffer, SubscriptionState } from '../../modules/vehicle-detection';
import { TripState } from '../models/TripState';
import * as tripStateService from './tripStateService';
import { t, getLanguage } from '../i18n';

/**
 * המנוי, מהצד של המסכים (החלטת הבעלים 28.12: חודש חינם ואז מנוי, לכל האפליקציה).
 *
 * ההחלטה מתי ההגנה נכבית ומתי לא - בצד הנייטיב, ב-SubscriptionRules.kt, כי
 * הבדיקה היומית רצה גם כשהאפליקציה סגורה. כאן רק שואלים ומציגים.
 */

/** מסך ניהול המנויים של Google Play: שם מבטלים, ושם רואים מתי התשלום הבא. */
export const MANAGE_SUBSCRIPTION_URL =
  'https://play.google.com/store/account/subscriptions?sku=little_shield_monthly&package=com.kidscarsafety.app';

/** האפליקציה באמצע נסיעה או אזהרה: לא מכבים עכשיו את ההגנה. */
export function isTripInProgress(state: TripState = tripStateService.getSnapshot().state): boolean {
  return state !== TripState.IDLE && state !== TripState.CONFIRMED_SAFE;
}

let inFlight: Promise<SubscriptionState> | null = null;

/** שואל את גוגל אם יש מנוי. כמה מסכים ששואלים יחד מקבלים אותה תשובה. */
export function refresh(): Promise<SubscriptionState> {
  if (!inFlight) {
    inFlight = vehicleDetection.refreshSubscription(isTripInProgress()).finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

/** האם המנוי בכלל מוצע, כלומר שיש מה להציג עליו. */
export function isSold(state: SubscriptionState): boolean {
  return state.status !== 'NOT_SOLD' && state.status !== 'UNKNOWN';
}

export interface Period {
  unit: 'day' | 'month' | 'year';
  count: number;
}

/** תקופה בתקן ISO 8601 (P1M, P30D, P4W2D, P1Y). null אם לא מובנת. */
export function parsePeriod(iso: string): Period | null {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/.exec(iso);
  if (!m) return null;
  const [years, months, weeks, days] = m.slice(1).map((n) => Number(n ?? 0));
  const inDays = weeks * 7 + days;
  if (years && !months && !inDays) return { unit: 'year', count: years };
  if (months && !years && !inDays) return { unit: 'month', count: months };
  if (inDays && !years && !months) return { unit: 'day', count: inDays };
  return null;
}

/** "29.90 ₪ בחודש". תקופה לא מוכרת: רק המחיר, וחלון התשלום של גוגל אומר את השאר. */
export function priceText(offer: SubscriptionOffer): string {
  const period = parsePeriod(offer.period);
  if (period?.count === 1 && period.unit === 'month') return t('{price} בחודש', { price: offer.price });
  if (period?.count === 1 && period.unit === 'year') return t('{price} בשנה', { price: offer.price });
  return offer.price;
}

export interface OfferTexts {
  headline: string;
  /** כמה זמן חינם, כמה אחר כך, ושזה מתחדש לבד. גוגל דורשת שכל זה יהיה כתוב. */
  terms: string;
  button: string;
}

export function offerTexts(offer: SubscriptionOffer): OfferTexts {
  const price = priceText(offer);
  const trial = offer.trial ? parsePeriod(offer.trial) : null;
  if (!offer.trial) {
    return {
      headline: price,
      terms: t('התשלום מתחדש לבד, עד שמבטלים.'),
      button: t('הפעל מנוי'),
    };
  }
  const isMonth = trial?.count === 1 && trial.unit === 'month';
  const headline = isMonth
    ? t('חודש ראשון בחינם')
    : trial?.unit === 'day'
      ? t('מתחילים בחינם: {days} ימים', { days: trial.count })
      : t('מתחילים בחינם');
  return {
    headline,
    terms: t('אחר כך {price}. התשלום מתחיל לבד בסוף התקופה החינמית ומתחדש, עד שמבטלים.', { price }),
    button: isMonth ? t('התחל חודש חינם') : t('התחל בחינם'),
  };
}

const LOCALES = { he: 'he-IL', en: 'en-GB', ru: 'ru-RU', ar: 'ar' } as const;

/** התאריך שבו ההגנה תיכבה, בשפת ההורה. אם כבר עבר (הכיבוי נדחה) - מחר. */
export function graceDateText(graceUntil: number, now: number = Date.now()): string {
  const at = new Date(Math.max(graceUntil, now + 24 * 60 * 60_000));
  return at.toLocaleDateString(LOCALES[getLanguage()], { day: 'numeric', month: 'long' });
}
