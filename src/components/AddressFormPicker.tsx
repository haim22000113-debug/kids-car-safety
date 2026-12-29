import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { theme } from '../theme';
import type { AddressForm } from '../i18n/addressForm';
import { t } from '../i18n';

interface Props {
  value: AddressForm | null;
  onChange: (form: AddressForm) => void;
}

/**
 * שני כפתורים גדולים: "בלשון זכר" / "בלשון נקבה". משמש בהגדרה הראשונית,
 * בהגדרות, ובשאלה החד-פעמית במסך הבית למשתמשים ותיקים. מוצג רק בעברית:
 * בשאר השפות אין הבדל בנוסח.
 */
export function AddressFormPicker({ value, onChange }: Props) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      <Choice title={t('בלשון זכר')} selected={value === 'male'} onPress={() => onChange('male')} />
      <Choice title={t('בלשון נקבה')} selected={value === 'female'} onPress={() => onChange('female')} />
    </View>
  );
}

function Choice({ title, selected, onPress }: { title: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityState={{ selected }}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.text, selected && styles.textSelected]}>
        {selected ? '✓ ' : ''}
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  choice: {
    flex: 1,
    minHeight: theme.minTouchTarget,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.sm,
  },
  choiceSelected: {
    borderColor: theme.colors.primary,
  },
  text: {
    fontSize: theme.typography.button,
    fontFamily: theme.fonts.medium,
    color: theme.colors.textPrimary,
  },
  textSelected: {
    color: theme.colors.primary,
    fontFamily: theme.fonts.bold,
  },
});
