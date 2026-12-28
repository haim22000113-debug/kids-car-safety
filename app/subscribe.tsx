import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as vehicleDetection from '../modules/vehicle-detection';
import type { SubscriptionPlan, SubscriptionState } from '../modules/vehicle-detection';
import { Button } from '../src/components/Button';
import { Icon, IconName } from '../src/components/Icon';
import { IconBadge } from '../src/components/Card';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { AUTO_CALL_SUPPORTED } from '../src/content/autoCall';
import { PRIVACY_POLICY_URL } from '../src/content/links';
import { t } from '../src/i18n';
import { TEXT_START } from '../src/i18n/rtl';
import * as protectionService from '../src/services/protectionService';
import * as subscription from '../src/services/subscription';
import { theme } from '../src/theme';

/**
 * מסך המנוי: חודש חינם ואז תשלום (החלטת הבעלים 28.12).
 *
 * גוגל דורשת שלפני הלחיצה יהיה כתוב: כמה זמן חינם, כמה עולה אחר כך, שהתשלום
 * מתחיל ומתחדש לבד, ואיך מבטלים. המחיר ואורך הניסיון מגיעים מגוגל ולא כתובים
 * כאן - כך המסך לא יכול להבטיח משהו אחר ממה שההורה ישלם.
 */
export default function Subscribe() {
  const params = useLocalSearchParams<{ fromOnboarding?: string }>();
  const fromOnboarding = params.fromOnboarding === '1';

  const [state, setState] = useState<SubscriptionState>(vehicleDetection.getSubscription());
  /** undefined - עוד טוען. ריק - אין תשובה מגוגל. */
  const [plans, setPlans] = useState<SubscriptionPlan[] | undefined>(undefined);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const buyLock = useRef(false);

  const load = useCallback(async () => {
    setPlans(undefined);
    const [nextState, nextPlans] = await Promise.all([
      subscription.refresh(),
      vehicleDetection.getSubscriptionPlans(),
    ]);
    setState(nextState);
    setPlans(subscription.sortPlans(nextPlans));
  }, []);

  useEffect(() => {
    void load();
    // חזרה ממסך המנויים של גוגל, שם אפשר לבטל או לחדש.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && !buyLock.current) void subscription.refresh().then(setState);
    });
    return () => sub.remove();
  }, [load]);

  const plan = plans?.find((p) => p.id === chosenId) ?? plans?.[0];
  const saving = subscription.yearlySaving(plans ?? []);

  const leave = () => {
    if (!fromOnboarding && router.canGoBack()) router.back();
    else router.replace('/home');
  };

  const onBuy = async () => {
    if (buyLock.current || !plan) return;
    buyLock.current = true;
    setBuying(true);
    setMessage(null);
    try {
      const result = await vehicleDetection.buySubscription(plan.id);
      setState(vehicleDetection.getSubscription());
      if (result === 'ACTIVE') {
        // לא מחכים למסך הבית: ההורה שילם, וההגנה צריכה לפעול מעכשיו.
        await protectionService.ensureProtectionRunning();
        leave();
      } else if (result === 'ERROR') {
        setMessage(t('ההרשמה לא הושלמה. בדוק שיש אינטרנט ונסה שוב.'));
      }
    } finally {
      buyLock.current = false;
      setBuying(false);
    }
  };

  const onRestore = async () => {
    setChecking(true);
    setMessage(null);
    const next = await subscription.refresh();
    setState(next);
    setChecking(false);
    if (next.status === 'ACTIVE' || next.status === 'ENDING') {
      await protectionService.ensureProtectionRunning();
    } else {
      setMessage(t('לא מצאנו מנוי פעיל. ודא שזה אותו חשבון Google שבו נרשמת.'));
    }
  };

  const subscribed = state.status === 'ACTIVE' || state.status === 'ENDING';
  const texts = plan ? subscription.planTexts(plan) : null;
  const included: { icon: IconName; text: string }[] = [
    { icon: 'car-sport-outline', text: t('זיהוי אוטומטי של סוף הנסיעה, ושאלה אם כל הילדים יצאו') },
    { icon: 'notifications-outline', text: t('אזעקה חזקה אם לא אישרת שראית') },
    ...(AUTO_CALL_SUPPORTED
      ? [{ icon: 'call-outline' as const, text: t('שיחה לאנשי הקשר שבחרת, אם עדיין אין תשובה') }]
      : []),
    { icon: 'lock-closed-outline', text: t('בלי פרסומות, והמידע שלך נשאר בטלפון') },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {fromOnboarding ? null : <ScreenHeader fallback="/home" />}
      <ScrollView contentContainerStyle={styles.content}>
        <IconBadge
          name={subscribed ? 'checkmark' : 'shield-checkmark'}
          color={theme.colors.textOnPrimary}
          background={subscribed ? theme.colors.success : theme.colors.primary}
          size={56}
        />

        {subscribed ? (
          <>
            <Text style={styles.title}>{t('המנוי פעיל')}</Text>
            <Text style={styles.terms}>
              {state.status === 'ENDING'
                ? t('ביטלת את המנוי. ההגנה ממשיכה עד סוף התקופה הנוכחית, ונזהיר אותך לפני שהיא נכבית.')
                : t('תודה! ההגנה פועלת, והמנוי מתחדש לבד עד שמבטלים.')}
            </Text>
          </>
        ) : plans === undefined ? (
          <ActivityIndicator style={styles.loader} color={theme.colors.primary} />
        ) : texts ? (
          <>
            {/* בלי ניסיון הכותרת היא המחיר, והוא כבר כתוב במסלולים. */}
            <Text style={styles.title}>
              {plans.length > 1 && !plan?.trial ? t('מנוי Little Shield') : texts.headline}
            </Text>
            {plans.length > 1 ? (
              <View style={styles.plans} accessibilityRole="radiogroup">
                {plans.map((p) => {
                  const chosen = p.id === plan?.id;
                  const badge = saving && subscription.isYearly(p) ? t('חוסכים {percent}%', { percent: saving }) : null;
                  return (
                    <Pressable
                      key={p.id}
                      style={[styles.plan, chosen ? styles.planChosen : null]}
                      onPress={() => setChosenId(p.id)}
                      disabled={buying}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: chosen }}
                      accessibilityLabel={[subscription.planName(p), subscription.priceText(p), badge].filter(Boolean).join(', ')}
                    >
                      <View style={styles.planTop}>
                        <Icon
                          name={chosen ? 'checkmark-circle' : 'ellipse-outline'}
                          size={20}
                          color={chosen ? theme.colors.primary : theme.colors.textSecondary}
                        />
                        <Text style={styles.planName}>{subscription.planName(p)}</Text>
                      </View>
                      <Text style={styles.planPrice}>{subscription.priceText(p)}</Text>
                      {badge ? <Text style={styles.planBadge}>{badge}</Text> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <Text style={styles.terms}>{texts.terms}</Text>
          </>
        ) : (
          <>
            <Text style={styles.title}>{t('מנוי Little Shield')}</Text>
            <Text style={styles.terms}>{t('לא הצלחנו לטעון את המחיר מ-Google Play. בדוק שיש אינטרנט ונסה שוב.')}</Text>
          </>
        )}

        {subscribed ? null : (
          <View style={[styles.notice, state.locked ? styles.noticeLocked : null]}>
            <Icon name="alert-circle" size={20} color={state.locked ? theme.colors.danger : theme.colors.warning} />
            <Text style={styles.noticeText}>
              {state.status === 'PENDING'
                ? t('התשלום שלך עוד לא הושלם. ההגנה תופעל כש-Google Play יאשר אותו.')
                : state.locked
                  ? t('בלי מנוי ההגנה כבויה, ולא יגיעו אליך אזהרות.')
                  : state.graceUntil
                    ? t('ההגנה עדיין פועלת. בלי מנוי היא תיכבה ב-{date}.', {
                        date: subscription.graceDateText(state.graceUntil),
                      })
                    : t('ההגנה פועלת רק עם מנוי.')}
            </Text>
          </View>
        )}

        <View style={styles.card}>
          {included.map((item) => (
            <View key={item.icon} style={styles.row}>
              <Icon name={item.icon} size={22} color={theme.colors.primary} />
              <Text style={styles.rowText}>{item.text}</Text>
            </View>
          ))}
        </View>

        <View style={styles.links}>
          <Pressable onPress={() => void Linking.openURL(subscription.MANAGE_SUBSCRIPTION_URL)} accessibilityRole="link" hitSlop={10}>
            <Text style={styles.link}>{t('ניהול המנוי')}</Text>
          </Pressable>
          <Pressable onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} accessibilityRole="link" hitSlop={10}>
            <Text style={styles.link}>{t('מדיניות פרטיות')}</Text>
          </Pressable>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {message ? (
          <Text style={styles.message} accessibilityLiveRegion="polite">
            {message}
          </Text>
        ) : null}
        {subscribed ? (
          <Button title={t('סיום')} onPress={leave} />
        ) : (
          <>
            {texts ? (
              <Button title={texts.button} onPress={onBuy} loading={buying} disabled={state.status === 'PENDING'} />
            ) : (
              <Button title={t('נסה שוב')} onPress={load} loading={plans === undefined} />
            )}
            {/* צמוד לכפתור ולא בתוך הגלילה: זה חייב להיות גלוי לפני שמתחייבים. */}
            <Text style={styles.small}>
              {t('מבטלים בכל רגע ב-Google Play, תחת "תשלומים ומינויים".')}
              {plan?.trial ? ` ${t('מי שמבטל לפני סוף התקופה החינמית לא משלם כלום.')}` : ''}
            </Text>
            <View style={styles.footerRow}>
              <Button title={t('כבר יש לי מנוי')} variant="ghost" onPress={onRestore} loading={checking} style={styles.half} />
              <Button title={t('לא עכשיו')} variant="ghost" onPress={leave} style={styles.half} />
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, paddingBottom: theme.spacing.md, flexGrow: 1, justifyContent: 'center' },
  loader: { marginVertical: theme.spacing.xl },
  title: {
    fontSize: theme.typography.hero,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginTop: theme.spacing.md,
  },
  terms: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.medium,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    lineHeight: 24,
    marginTop: theme.spacing.sm,
  },
  plans: { flexDirection: 'row', gap: theme.spacing.sm, marginTop: theme.spacing.md },
  plan: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.border,
    padding: theme.spacing.md - 4,
    gap: 2,
  },
  planChosen: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primarySoft },
  planTop: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  planName: { fontSize: theme.typography.body, fontFamily: theme.fonts.semibold, color: theme.colors.textPrimary },
  planPrice: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
  },
  planBadge: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.semibold,
    color: theme.colors.success,
    textAlign: TEXT_START,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md + 4,
    gap: theme.spacing.sm + 4,
    marginTop: theme.spacing.md,
    ...theme.shadows.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md },
  rowText: {
    flex: 1,
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
    lineHeight: 22,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.warningSoft,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  noticeLocked: { backgroundColor: theme.colors.dangerSoft },
  noticeText: {
    flex: 1,
    fontSize: theme.typography.caption + 1,
    fontFamily: theme.fonts.medium,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
    lineHeight: 20,
  },
  small: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: theme.spacing.sm,
  },
  links: { flexDirection: 'row', justifyContent: 'center', gap: theme.spacing.lg, marginTop: theme.spacing.sm },
  link: { fontSize: theme.typography.caption, fontFamily: theme.fonts.semibold, color: theme.colors.primary },
  footer: { paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.md, paddingTop: theme.spacing.sm },
  footerRow: { flexDirection: 'row', gap: theme.spacing.sm },
  half: { flex: 1, paddingHorizontal: theme.spacing.sm },
  message: {
    fontSize: theme.typography.caption + 1,
    fontFamily: theme.fonts.medium,
    color: theme.colors.danger,
    textAlign: 'center',
    marginBottom: theme.spacing.sm,
  },
});
