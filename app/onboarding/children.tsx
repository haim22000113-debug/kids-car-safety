import React, { useEffect, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FormScreen } from '../../src/components/FormScreen';
import { TextField } from '../../src/components/TextField';
import { Button } from '../../src/components/Button';
import { theme } from '../../src/theme';
import { TEXT_RIGHT } from '../../src/i18n/rtl';
import { UserStorage } from '../../src/storage';
import { Child } from '../../src/models';
import { g, useAddressForm } from '../../src/content/addressForm';

interface ChildDraft {
  name: string;
  age: string;
}

/**
 * Children Setup (סעיף 7).
 *
 * המשתמש כבר נשמר במסך הקודם. כאן רק מעדכנים את הילדים שלו, ולא יוצרים
 * משתמש חדש - כך חזרה אחורה וקדימה לא מייצרת משתמש כפול, ומה שהוזן
 * נשאר כשחוזרים למסך (משוב בודקים, 29.12.2026: לא הייתה דרך לחזור שלב).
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

  // ילדים שכבר הוזנו (חזרה מהשלב הבא, או הגדרה שנקטעה): ממלאים לפי הסדר.
  useEffect(() => {
    UserStorage.getUser().then((user) => {
      if (!user || user.children.length === 0) return;
      setChildren(
        Array.from({ length: count }, (_, i) => {
          const c = user.children[i];
          return c ? { name: c.name, age: String(c.age) } : { name: '', age: '' };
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
        setError(g('אנא מלא שם לכל ילד', 'אנא מלאי שם לכל ילד'));
        return;
      }
      const age = parseInt(child.age, 10);
      if (!child.age || Number.isNaN(age) || age < 0 || age > 17) {
        setError(g('אנא מלא גיל תקין (0-17) לכל ילד', 'אנא מלאי גיל תקין (0-17) לכל ילד'));
        return;
      }
    }

    setSaving(true);
    const existing = await UserStorage.getUser();
    const childList: Child[] = children.map((c, index) => ({
      // ילד שכבר נשמר שומר על המזהה שלו.
      id: existing?.children[index]?.id ?? `child_${Date.now()}_${index}`,
      name: c.name.trim(),
      age: parseInt(c.age, 10),
      active: true,
    }));
    await UserStorage.updateUser({ children: childList });
    setSaving(false);

    // push ולא replace: כך "חזרה" (גם בכפתור של הטלפון) מגיעה לכאן שוב.
    router.push({ pathname: '/settings/emergency-contact', params: { fromOnboarding: '1' } });
  };

  return (
    <FormScreen
      showBack
      backLabel="חזרה"
      backFallback="/onboarding/user"
      footer={<Button title="המשך" onPress={onContinue} loading={saving} />}
    >
      <Text style={styles.title}>הוספת ילדים</Text>

      {children.map((child, index) => (
        <View key={index} style={styles.childBlock}>
          <Text style={styles.childLabel}>ילד {index + 1}</Text>
          <TextField
            label="שם"
            value={child.name}
            onChangeText={(text) => updateChild(index, { name: text })}
            placeholder="לדוגמה: נועם"
          />
          <TextField
            label="גיל"
            value={child.age}
            onChangeText={(text) => updateChild(index, { age: text.replace(/[^0-9]/g, '') })}
            placeholder="לדוגמה: 4"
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
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
  },
  childBlock: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  childLabel: {
    fontSize: theme.typography.body,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.primary,
    marginBottom: theme.spacing.sm,
    textAlign: TEXT_RIGHT,
  },
  formError: {
    color: theme.colors.danger,
    fontSize: theme.typography.body,
    textAlign: 'center',
    marginTop: theme.spacing.xs,
  },
});
