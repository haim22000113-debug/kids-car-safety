import React, { useEffect, useState } from 'react';
import { Text, StyleSheet, Share } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FormScreen } from '../../src/components/FormScreen';
import { TextField } from '../../src/components/TextField';
import { Button } from '../../src/components/Button';
import { theme } from '../../src/theme';
import { ScreenIntro } from '../../src/components/ScreenIntro';
import { TEXT_START } from '../../src/i18n/rtl';
import { AUTO_CALL_SUPPORTED } from '../../src/content/autoCall';
import { UserStorage } from '../../src/storage';
import { trackEvent } from '../../src/analytics/analyticsService';
import { AnalyticsEvent } from '../../src/analytics/events';
import { syncNativeConfig } from '../../src/services/protectionService';
import { buildContactBriefing } from '../../src/content/contactBriefing';
import { t } from '../../src/i18n';

// Emergency Contact (סעיף 15) - נגיש גם מ-Onboarding וגם מ-Settings.
export default function EmergencyContact() {
  const params = useLocalSearchParams<{ fromOnboarding?: string }>();
  const fromOnboarding = params.fromOnboarding === '1';

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** אחרי שמירה: מציעים לשלוח לאיש הקשר הסבר מה פירוש שיחה מהאפליקציה. */
  const [briefing, setBriefing] = useState<string | null>(null);

  useEffect(() => {
    // כשמגיעים מ-Settings (לא מ-Onboarding) - טוענים איש קשר קיים אם יש.
    if (fromOnboarding) return;
    UserStorage.getUser().then((user) => {
      if (user?.emergencyContact) {
        setName(user.emergencyContact.name);
        setPhone(user.emergencyContact.phone);
      }
    });
  }, [fromOnboarding]);

  const onSave = async () => {
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedName || !trimmedPhone) {
      setError(t('אנא מלא שם ומספר טלפון'));
      return;
    }
    if (trimmedPhone.replace(/[^0-9]/g, '').length < 9) {
      setError(t('מספר הטלפון לא תקין'));
      return;
    }

    setSaving(true);
    await UserStorage.updateUser({ emergencyContact: { name: trimmedName, phone: trimmedPhone } });
    trackEvent(AnalyticsEvent.EMERGENCY_CONTACT_ADDED);
    // בלי זה הצד הנייטיב היה מתקשר למספר הישן, או לאף אחד.
    await syncNativeConfig();

    const user = await UserStorage.getUser();
    setBriefing(buildContactBriefing(trimmedName, user?.name ?? ''));
    setSaving(false);
  };

  /**
   * בהגדרה הראשונית ממשיכים להרשאות המודרכות, ומשם למסך הבית.
   * קודם ההגדרה נגמרה כאן, והורה חדש הגיע למסך הבית בלי שאף אחד ביקש
   * ממנו הרשאות - רק קישור קטן "הגדר הרשאות" בכרטיס ההגנה.
   */
  const toPermissions = () =>
    router.replace({ pathname: '/permissions', params: { fromOnboarding: '1' } });

  const finish = () => {
    if (fromOnboarding) {
      toPermissions();
    } else {
      router.back();
    }
  };

  /**
   * שיחה מהאפליקציה מגיעה לאיש הקשר כשיחה שקטה מהמספר של ההורה. בלי הסבר
   * מראש הוא עלול לחשוב שזו טעות ולנתק. השיתוף פותח את חלון השיתוף של
   * הטלפון (וואטסאפ, SMS...) - בלי הרשאות ובלי שהאפליקציה שולחת בעצמה.
   */
  const sendBriefing = async () => {
    if (!briefing) return;
    try {
      await Share.share({ message: briefing });
    } catch {
      // ההורה ביטל את השיתוף - לא קריטי.
    }
  };

  if (briefing) {
    return (
      <FormScreen
        showBack={false}
        backFallback="/settings"
        footer={
          <>
            <Button title={t('שלח הודעה ל{name}', { name: name.trim() })} icon="share-social-outline" onPress={sendBriefing} />
            <Button title={t('המשך')} variant="ghost" onPress={finish} style={styles.skipButton} />
          </>
        }
      >
        <ScreenIntro
          icon="chatbubble-ellipses-outline"
          title={t('כדאי לספר ל{name}', { name: name.trim() })}
          subtitle={
            AUTO_CALL_SUPPORTED
              ? t('אם האפליקציה תתקשר, השיחה תגיע מהמספר שלך ואף אחד לא ידבר. שלח הודעה קצרה שמסבירה מה לעשות אם זה קורה:')
              : t('שלח הודעה קצרה שמסבירה למה אולי תתקשר מתוך האפליקציה:')
          }
        />
        <Text style={styles.preview}>{briefing}</Text>
      </FormScreen>
    );
  }

  const onSkip = () => {
    toPermissions();
  };

  return (
    <FormScreen
      showBack={!fromOnboarding}
      backFallback="/settings"
      footer={
        <>
          <Button title={t('שמור')} onPress={onSave} loading={saving} />
          {fromOnboarding ? (
            <Button title={t('דלג לבינתיים')} variant="ghost" onPress={onSkip} style={styles.skipButton} />
          ) : null}
        </>
      }
    >
      <ScreenIntro
        icon="call"
        title={t('איש קשר לחירום')}
        subtitle={
          AUTO_CALL_SUPPORTED
            ? t('אם לא תאשר שראית את ההתראות תוך ארבע דקות, נתקשר לאדם הזה.')
            : t('בזמן אזהרה, לחיצה אחת תתקשר לאדם הזה. באייפון האפליקציה לא יכולה להתקשר בעצמה.')
        }
        step={fromOnboarding ? 3 : undefined}
        steps={fromOnboarding ? 4 : undefined}
      />

      <TextField
        label={t('שם')}
        value={name}
        onChangeText={(text) => {
          setName(text);
          if (error) setError(null);
        }}
        placeholder={t('לדוגמה: אמא')}
      />
      <TextField
        label={t('מספר טלפון')}
        value={phone}
        onChangeText={(text) => {
          setPhone(text.replace(/[^0-9-]/g, ''));
          if (error) setError(null);
        }}
        placeholder={t('לדוגמה: 0501234567')}
        keyboardType="phone-pad"
        error={error}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: theme.typography.subtitle,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: theme.spacing.sm,
  },
  subtitle: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
  },
  preview: {
    fontSize: theme.typography.body - 1,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textPrimary,
    backgroundColor: theme.colors.primarySoft,
    borderRadius: theme.radius.lg,
    borderTopRightRadius: 4,
    padding: theme.spacing.md,
    lineHeight: 23,
    textAlign: TEXT_START,
  },
  skipButton: {
    marginTop: theme.spacing.sm,
  },
});
