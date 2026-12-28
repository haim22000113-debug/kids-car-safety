import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import * as vehicleDetection from '../../modules/vehicle-detection';
import { t } from '../i18n';
import { TEXT_START } from '../i18n/rtl';
import * as subscription from '../services/subscription';
import { theme } from '../theme';
import { Button } from './Button';
import { Card, ListRow } from './Card';

/** המנוי במסך ההגדרות. לא מוצג כל עוד המנוי לא הוגדר ב-Play Console. */
export function SubscriptionCard() {
  const [state, setState] = useState(vehicleDetection.getSubscription());
  useEffect(() => {
    let alive = true;
    void subscription.refresh().then((s) => {
      if (alive) setState(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!subscription.isSold(state)) return null;
  const subscribed = state.status === 'ACTIVE' || state.status === 'ENDING';

  return (
    <Card title={t('מנוי')} icon="card-outline">
      <Text style={styles.text}>
        {state.status === 'ACTIVE'
          ? t('המנוי פעיל ומתחדש לבד.')
          : state.status === 'ENDING'
            ? t('ביטלת את המנוי. ההגנה ממשיכה עד סוף התקופה הנוכחית, ונזהיר אותך לפני שהיא נכבית.')
            : state.locked
              ? t('אין מנוי פעיל, וההגנה כבויה.')
              : t('אין מנוי פעיל. ההגנה תיכבה ב-{date}.', { date: subscription.graceDateText(state.graceUntil) })}
      </Text>
      {subscribed ? null : <Button title={t('הפעל מנוי')} onPress={() => router.push('/subscribe')} />}
      <ListRow
        icon="open-outline"
        label={t('ניהול או ביטול ב-Google Play')}
        onPress={() => void Linking.openURL(subscription.MANAGE_SUBSCRIPTION_URL)}
        last
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
    lineHeight: 22,
    marginBottom: theme.spacing.sm,
  },
});
