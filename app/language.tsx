import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '../src/theme';
import { Icon } from '../src/components/Icon';
import { IconBadge } from '../src/components/Card';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { LANGUAGES, Lang, getLanguage, changeLanguage, t } from '../src/i18n';

/**
 * בחירת שפה: המסך הראשון בהתקנה חדשה, וגם מההגדרות.
 *
 * הכותרת כתובה בארבע השפות, כי ברגע הזה עוד לא ידוע מה ההורה קורא. כל שפה
 * מוצגת בשמה שלה. בחירה של שפה אחרת טוענת את האפליקציה מחדש (הכיוון משתנה).
 */
export default function LanguageScreen() {
  const params = useLocalSearchParams<{ fromSettings?: string }>();
  const fromSettings = params.fromSettings === '1';
  const current = getLanguage();
  const [switching, setSwitching] = useState<Lang | null>(null);

  const choose = (lang: Lang) => {
    if (switching) return;
    setSwitching(lang);
    const restarting = changeLanguage(lang);
    if (restarting) return; // האפליקציה עולה מחדש בשפה החדשה.
    setSwitching(null);
    if (fromSettings) router.back();
    else router.replace('/');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {fromSettings ? <ScreenHeader title={t('שפה')} /> : null}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.intro}>
          <IconBadge name="language-outline" color={theme.colors.primary} background={theme.colors.primarySoft} size={64} />
          <Text style={styles.title}>בחירת שפה</Text>
          <Text style={styles.subtitle}>Choose language · Выберите язык · اختر اللغة</Text>
        </View>

        <View style={styles.list}>
          {LANGUAGES.map((lang) => {
            const selected = (switching ?? current) === lang.code;
            return (
              <Pressable
                key={lang.code}
                onPress={() => choose(lang.code)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={lang.name}
                style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.pressed]}
              >
                <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{lang.name}</Text>
                {selected ? (
                  <Icon name="checkmark-circle" size={24} color={theme.colors.primary} />
                ) : (
                  <View style={styles.radio} />
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, flexGrow: 1, justifyContent: 'center' },
  intro: { alignItems: 'center', marginBottom: theme.spacing.xl },
  title: {
    fontSize: theme.typography.title - 2,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginTop: theme.spacing.md,
  },
  subtitle: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: theme.spacing.xs,
    lineHeight: 23,
  },
  list: { gap: theme.spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 60,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 2,
    borderColor: theme.colors.border,
    ...theme.shadows.card,
  },
  optionSelected: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primarySoft },
  pressed: { opacity: 0.7 },
  optionText: {
    fontSize: theme.typography.subtitle,
    fontFamily: theme.fonts.semibold,
    color: theme.colors.textPrimary,
  },
  optionTextSelected: { color: theme.colors.primary },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: theme.colors.border },
});
