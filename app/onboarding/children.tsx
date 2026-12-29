import React, { useEffect, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FormScreen } from '../../src/components/FormScreen';
import { TextField } from '../../src/components/TextField';
import { Button } from '../../src/components/Button';
import { theme } from '../../src/theme';
import { ScreenIntro } from '../../src/components/ScreenIntro';
import { TEXT_START } from '../../src/i18n/rtl';
import { UserStorage } from '../../src/storage';
import { Child } from '../../src/models';
import { t, tg, useAddressForm } from '../../src/i18n';

interface ChildDraft {
  id?: string;
  name: string;
  age: string;
}

/**
 * Children Setup (סעיף 7).
 *
 * המשתמש נוצר כבר במסך הקודם (onboardingCompleted=false). כאן רק
 * מעדכנים את רשימת הילדים, כך שחזרה למסך הזה ממלאת אותו מחדש ולא
 * יוצרת ילדים כפולים. ההגדרה מסומנת כגמורה בסוף מסך ההרשאות.
 */
export default function OnboardingChildren() {
  useAddressForm();
  const params = useLocalSearchParams<{ count: string }>();
  const count = Math.max(1, Math.min(10, parseInt(params.count ?? '1', 10) || 1));

  const [children, setChildren] = useState<ChildDraft[]>(
    Array.from({ length: count }, () => ({ name: '', age: '' }))
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // ילדים שכבר הוזנו (חזרה מהמסך הבא): ממלאים לפי הסדר, ומתאימים
  // לכמות שנבחרה עכשיו במסך הקודם.
  useEffect(() => {
    UserStorage.getUser().then((user) => {
      if (!user || user.children.length === 0) return;
      setChildren(
        Array.from({ length: count }, (_, i) => {
          const c = user.children[i];
          return c ? { id: c.id, name: c.name, age: String(c.age) } : { name: '', age: '' };
        })
      );
    });
  }, [count]);

  const updateChild = (index: number, patch: Partial<ChildDraft>) => {
    setChildren((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
    if (error) setError(null);
  };

  const onContinue = async () => {
    for (const child of children) {
      if (!child.name.trim()) {
        setError(tg('אנא מלא שם לכל ילד', 'אנא מלאי שם לכל ילד'));
        return;
      }
      const age = parseInt(child.age, 10);
      if (!child.age || Number.isNaN(age) || age < 0 || age > 17) {
        setError(tg('אנא מלא גיל תקין (0-17) לכל ילד', 'אנא מלאי גיל תקין (0-17) לכל ילד'));
        return;
      }
    }

    setSaving(true);
    const childList: Child[] = children.map((c, index) => ({
      id: c.id ?? `child_${Date.now()}_${index}`,
      name: c.name.trim(),
      age: parseInt(c.age, 10),
      active: true,
    }));
    await UserStorage.updateUser({ children: childList });
    setSaving(false);

    router.push({ pathname: '/settings/emergency-contact', params: { fromOnboarding: '1' } });
  };

  return (
    <FormScreen
      footer={<Button title={t('המשך')} onPress={onContinue} loading={saving} />}
      showBack
      backLabel={t('חזרה')}
      backFallback="/onboarding/user"
    >
      <ScreenIntro
        icon="happy-outline"
        title={t('הוספת ילדים')}
        subtitle={t('השמות מופיעים רק בטלפון שלך, בברכות ובתזכורות.')}
        step={2}
        steps={4}
      />

      {children.map((child, index) => (
        <View key={index} style={styles.childBlock}>
          <Text style={styles.childLabel}>{t('ילד {n}', { n: index + 1 })}</Text>
          <TextField
            label={t('שם')}
            value={child.name}
            onChangeText={(text) => updateChild(index, { name: text })}
            placeholder={t('לדוגמה: נועם')}
          />
          <TextField
            label={t('גיל')}
            value={child.age}
            onChangeText={(text) => updateChild(index, { age: text.replace(/[^0-9]/g, '') })}
            placeholder={t('לדוגמה: 4')}
            keyboardType="number-pad"
            maxLength={2}
          />
        </View>
      ))}
      {error ? <Text style={styles.formError}>{error}</Text> : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: theme.typography.subtitle,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
  },
  childBlock: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    ...theme.shadows.card,
  },
  childLabel: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.medium,
    color: theme.colors.primary,
    marginBottom: theme.spacing.sm,
    textAlign: TEXT_START,
  },
  formError: {
    color: theme.colors.danger,
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    textAlign: 'center',
    marginTop: theme.spacing.xs,
  },
});
