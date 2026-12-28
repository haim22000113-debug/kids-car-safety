import * as vehicleDetection from '../../modules/vehicle-detection';
import type { SubscriptionPlan, SubscriptionState } from '../../modules/vehicle-detection';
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

function every(plan: SubscriptionPlan): 'month' | 'year' | null {
  const period = parsePeriod(plan.period);
  return period?.count === 1 && period.unit !== 'day' ? period.unit : null;
}

/** "29.90 ₪ בחודש". תקופה לא מוכרת: רק המחיר, וחלון התשלום של גוגל אומר את השאר. */
export function priceText(plan: SubscriptionPlan): string {
  if (every(plan) === 'month') return t('{price} בחודש', { price: plan.price });
  if (every(plan) === 'year') return t('{price} בשנה', { price: plan.price });
  return plan.price;
}

export function isYearly(plan: SubscriptionPlan): boolean {
  return every(plan) === 'year';
}

/** החודשי ראשון, כי הוא גם זה שמסומן מראש: ההתחייבות הקטנה. */
export function sortPlans(plans: SubscriptionPlan[]): SubscriptionPlan[] {
  const order = (p: SubscriptionPlan) => [every(p) === 'month', every(p) === 'year', true].indexOf(true);
  return [...plans].sort((a, b) => order(a) - order(b));
}

export function planName(plan: SubscriptionPlan): string {
  const unit = every(plan);
  return unit === 'month' ? t('חודשי') : unit === 'year' ? t('שנתי') : t('מנוי');
}

/**
 * כמה אחוזים המסלול השנתי חוסך לעומת 12 חודשים. מעוגל למטה, כדי לא להבטיח יותר
 * ממה שיש. null אם אין חיסכון או אין למה להשוות.
 */
export function yearlySaving(plans: SubscriptionPlan[]): number | null {
  const month = plans.find((p) => every(p) === 'month');
  const year = plans.find((p) => every(p) === 'year');
  if (!month || !year || !(month.amount > 0) || !(year.amount > 0)) return null;
  const percent = Math.floor((1 - year.amount / (month.amount * 12)) * 100);
  return percent > 0 ? percent : null;
}

export interface PlanTexts {
  headline: string;
  /** כמה זמן חינם, כמה אחר כך, ושזה מתחדש לבד. גוגל דורשת שכל זה יהיה כתוב. */
  terms: string;
  button: string;
}

export function planTexts(plan: SubscriptionPlan): PlanTexts {
  const price = priceText(plan);
  const trial = plan.trial ? parsePeriod(plan.trial) : null;
  if (!plan.trial) {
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

/** שורה אחת עם כל המחירים, למסך הפתיחה. null כשאין מה להציג. */
export function plansSummary(plans: SubscriptionPlan[]): string | null {
  const [first, second] = sortPlans(plans);
  if (!first) return null;
  const texts = planTexts(first);
  if (!second) return `${texts.headline}. ${texts.terms}`;
  const both = t('{price} או {other}', { price: priceText(first), other: priceText(second) });
  // רק אם החודש החינמי קיים בשני המסלולים אפשר להבטיח אותו לפני שבוחרים.
  return first.trial && first.trial === second.trial
    ? `${texts.headline}. ${t('אחר כך {price}. התשלום מתחיל לבד בסוף התקופה החינמית ומתחדש, עד שמבטלים.', { price: both })}`
    : `${both}. ${t('התשלום מתחדש לבד, עד שמבטלים.')}`;
}

const LOCALES = { he: 'he-IL', en: 'en-GB', ru: 'ru-RU', ar: 'ar' } as const;

/** התאריך שבו ההגנה תיכבה, בשפת ההורה. אם כבר עבר (הכיבוי נדחה) - מחר. */
export function graceDateText(graceUntil: number, now: number = Date.now()): string {
  const at = new Date(Math.max(graceUntil, now + 24 * 60 * 60_000));
  return at.toLocaleDateString(LOCALES[getLanguage()], { day: 'numeric', month: 'long' });
}
