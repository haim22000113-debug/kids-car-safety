import React, { useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { FormScreen } from '../../src/components/FormScreen';
import { TextField } from '../../src/components/TextField';
import { Stepper } from '../../src/components/Stepper';
import { Button } from '../../src/components/Button';
import { theme } from '../../src/theme';
import { getParentDraft, saveParentDraft } from '../../src/onboarding/draft';

// Onboarding - פרטי הורה (סעיף 7): שם פרטי + מספר ילדים.
// זה השלב הראשון, ולכן אין בו כפתור חזרה. הערכים נטענים מהטיוטה כדי שמי
// שחזר לכאן ממסך הילדים יראה את מה שכבר הקליד.
export default function OnboardingUser() {
  const [firstName, setFirstName] = useState(() => getParentDraft().parentName);
  const [childrenCount, setChildrenCount] = useState(() => getParentDraft().childrenCount);
  const [error, setError] = useState<string | null>(null);

  const onContinue = () => {
    const trimmed = firstName.trim();
    if (!trimmed) {
      setError('אנא הכנס שם פרטי');
      return;
    }
    saveParentDraft(trimmed, childrenCount);
    router.push({
      pathname: '/onboarding/children',
      params: { name: trimmed, count: String(childrenCount) },
    });
  };

  return (
    <FormScreen footer={<Button title="המשך" onPress={onContinue} />}>
      <Text style={styles.title}>ספר לנו קצת עליך</Text>

      <TextField
        label="שם פרטי"
        value={firstName}
        onChangeText={(text) => {
          setFirstName(text);
          if (error) setError(null);
        }}
        placeholder="לדוגמה: נועה"
        error={error}
        autoFocus
      />

      <Stepper label="כמה ילדים במעקב?" value={childrenCount} onChange={setChildrenCount} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: theme.typography.subtitle,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
  },
});
