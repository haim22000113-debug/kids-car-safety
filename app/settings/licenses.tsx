import React, { useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '../../src/theme';
import { TEXT_LEFT, TEXT_START } from '../../src/i18n/rtl';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { CREDITS_LINE, CREDITS_LINE_EN, SHOW_ENGLISH_CREDITS } from '../../src/content/credits';
import { Icon } from '../../src/components/Icon';
import { LICENSE_TEXTS, OSS_PACKAGES, OssPackage } from '../../src/content/openSourceLicenses';
import { t } from '../../src/i18n';

/**
 * רישיונות קוד פתוח (14.12.2026, בקשת הבעלים).
 *
 * רוב הספריות שהאפליקציה בנויה מהן מתירות שימוש חופשי בתנאי שמציגים את
 * הודעת זכויות היוצרים ואת נוסח הרישיון. הרשימה נוצרת אוטומטית על ידי
 * scripts/generate-licenses.js - לא לערוך אותה ידנית.
 *
 * נוסחי הרישיון באנגלית (זה הנוסח המחייב), ולכן מוצגים משמאל לימין.
 */

const ANDROID_SDK_TERMS = 'https://developer.android.com/studio/terms';

function licenseIds(license: string): string[] {
  return license
    .replace(/[()]/g, '')
    .split(/\s+(?:AND|OR)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function PackageRow({ item }: { item: OssPackage }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${item.name}, ${item.license}`}
        style={styles.rowHead}
      >
        <View style={styles.rowText}>
          <Text style={styles.name}>{item.name}</Text>
          <Text style={styles.meta}>
            {item.license}
            {item.version ? ` · ${item.version}` : ''}
          </Text>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.colors.textMuted} />
      </Pressable>

      {open ? (
        <View style={styles.details}>
          {item.copyright ? <Text style={styles.legal}>{item.copyright}</Text> : null}
          {licenseIds(item.license).map((id) => (
            <Text key={id} style={styles.legal}>
              {LICENSE_TEXTS[id] ?? (id === 'Android SDK License' ? ANDROID_SDK_TERMS : id)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function Licenses() {
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('רישיונות קוד פתוח')} fallback="/settings" />
      <FlatList
        data={OSS_PACKAGES}
        keyExtractor={(p) => p.name}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Text style={styles.intro}>
            {`Little Shield ${CREDITS_LINE}.`}
            {SHOW_ENGLISH_CREDITS ? `\nLittle Shield: ${CREDITS_LINE_EN}.` : ''}
            {'\n\n'}
            {t('Little Shield בנויה בעזרת ספריות קוד פתוח. תודה למפתחים שלהן. לחיצה על ספרייה מציגה את הודעת זכויות היוצרים ואת נוסח הרישיון שלה.')}
          </Text>
        }
        renderItem={({ item }) => <PackageRow item={item} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  list: { paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.xl },
  intro: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: TEXT_START,
    lineHeight: 24,
    marginBottom: theme.spacing.md,
  },
  row: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    marginBottom: theme.spacing.sm,
    ...theme.shadows.card,
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md, padding: theme.spacing.md },
  rowText: { flex: 1 },
  name: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.medium,
    color: theme.colors.textPrimary,
    textAlign: TEXT_LEFT,
    writingDirection: 'ltr',
  },
  meta: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textMuted,
    textAlign: TEXT_LEFT,
    writingDirection: 'ltr',
    marginTop: 2,
  },
  details: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
    padding: theme.spacing.md,
    gap: theme.spacing.md,
  },
  legal: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: TEXT_LEFT,
    writingDirection: 'ltr',
    lineHeight: 18,
  },
});
