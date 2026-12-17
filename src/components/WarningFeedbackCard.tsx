import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { theme } from '../theme';
import { Icon } from './Icon';
import {
  VERDICT_LABELS,
  WarningVerdict,
  formatWarningTime,
  isFalseAlarm,
  submitWarningFeedback,
} from '../services/warningFeedback';
import { t } from '../i18n';

interface Props {
  warningAt: number;
  /** נקרא אחרי שההורה ענה וראה את התודה. */
  onDone: () => void;
}

/**
 * "האזהרה ב-10:03 הייתה במקום?" במסך הבית.
 *
 * שני שלבים, כדי שכל שלב יהיה שאלה של כן/לא: קודם "במקום?" ואז "מה בדיוק".
 * חמישה כפתורים בבת אחת זה טופס, והורים לא ממלאים טפסים.
 */
export function WarningFeedbackCard({ warningAt, onDone }: Props) {
  const [step, setStep] = useState<'ask' | 'yes' | 'no' | 'thanks'>('ask');
  const [thanks, setThanks] = useState('');

  const answer = async (verdict: WarningVerdict) => {
    await submitWarningFeedback(warningAt, verdict);
    if (verdict === 'UNSURE') {
      onDone();
      return;
    }
    setThanks(
      isFalseAlarm(verdict)
        ? t('תודה. רשמנו את זה ביומן, וזה יעזור לנו לתקן.')
        : verdict === 'LATE'
          ? t('תודה. רשמנו את זה ביומן.')
          : t('תודה! טוב לדעת שזה עובד.')
    );
    setStep('thanks');
    setTimeout(onDone, 2500);
  };

  const option = (verdict: WarningVerdict) => (
    <Pressable
      key={verdict}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
      onPress={() => answer(verdict)}
      accessibilityRole="button"
      accessibilityLabel={t(VERDICT_LABELS[verdict])}
    >
      <Text style={styles.optionText}>{t(VERDICT_LABELS[verdict])}</Text>
    </Pressable>
  );

  return (
    <View style={styles.card}>
      {step === 'thanks' ? (
        <Text style={styles.title}>{thanks}</Text>
      ) : (
        <>
          <Text style={styles.title}>{t('האזהרה של {time} הייתה במקום?', { time: formatWarningTime(warningAt) })}</Text>
          {step === 'ask' ? (
            <>
              <View style={styles.row}>
                <Pressable
                  style={({ pressed }) => [styles.option, styles.half, pressed && styles.pressed]}
                  onPress={() => setStep('yes')}
                  accessibilityRole="button"
                  accessibilityLabel={t('כן, יצאתי מהרכב')}
                >
                  <View style={styles.optionRow}>
                    <Icon name="thumbs-up-outline" size={18} color={theme.colors.primary} />
                    <Text style={styles.optionText}>{t('כן')}</Text>
                  </View>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.option, styles.half, pressed && styles.pressed]}
                  onPress={() => setStep('no')}
                  accessibilityRole="button"
                  accessibilityLabel={t('לא, זו הייתה טעות')}
                >
                  <View style={styles.optionRow}>
                    <Icon name="thumbs-down-outline" size={18} color={theme.colors.primary} />
                    <Text style={styles.optionText}>{t('לא, טעות')}</Text>
                  </View>
                </Pressable>
              </View>
              <Pressable onPress={() => answer('UNSURE')} accessibilityRole="button" style={styles.skip}>
                <Text style={styles.skipText}>{t('לא זוכר')}</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.column}>
              {(step === 'yes' ? (['CORRECT', 'LATE'] as const) : (['STILL_DRIVING', 'NOT_IN_CAR'] as const)).map(
                option
              )}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    marginTop: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md,
    ...theme.shadows.card,
  },
  title: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.medium,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  row: { flexDirection: 'row', gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  column: { gap: theme.spacing.sm, marginTop: theme.spacing.sm },
  half: { flex: 1 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  option: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: theme.spacing.md,
  },
  pressed: { backgroundColor: theme.colors.primarySoft },
  optionText: { fontSize: theme.typography.body, color: theme.colors.primary, fontFamily: theme.fonts.medium },
  skip: { alignSelf: 'center', paddingVertical: theme.spacing.sm, paddingHorizontal: theme.spacing.md },
  skipText: { fontSize: theme.typography.caption, fontFamily: theme.fonts.regular, color: theme.colors.textSecondary },
});
