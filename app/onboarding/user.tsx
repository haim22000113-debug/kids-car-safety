import React, { useEffect, useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { FormScreen } from '../../src/components/FormScreen';
import { TextField } from '../../src/components/TextField';
import { Stepper } from '../../src/components/Stepper';
import { Button } from '../../src/components/Button';
import { AddressFormPicker } from '../../src/components/AddressFormPicker';
import { theme } from '../../src/theme';
import { TEXT_RIGHT } from '../../src/i18n/rtl';
import { UserStorage } from '../../src/storage';
import { createDefaultUser } from '../../src/models';
import { AddressForm, g, setAddressFormCache, useAddressForm } from '../../src/content/addressForm';
import { changeAddressForm } from '../../src/services/addressFormService';

/**
 * Onboarding - פרטי הורה (סעיף 7): איך לפנות אליו, שם פרטי, מספר ילדים.
 *
 * הפנייה נשאלת ראשונה, לפני השם, כי כבר המסך הזה פונה להורה (משוב
 * בודקים, 29.12.2026). השאלה עצמה ניטרלית, והמסך מתעדכן מיד לפי הבחירה.
 *
 * המשתמש נשמר כבר כאן, עם onboardingCompleted=false. כך חזרה מהשלבים
 * הבאים (או סגירת האפליקציה באמצע) לא מאבדת את מה שהוזן, ולא נוצר
 * משתמש כפול. ההגדרה מסומנת כגמורה רק בסוף מסך ההרשאות.
 */
export default function OnboardingUser() {
  const form = useAddressForm();
  const [chosen, setChosen] = useState<AddressForm | null>(null);
  const [firstName, setFirstName] = useState('');
  const [childrenCount, setChildrenCount] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // חזרה מהמסך הבא, או הגדרה שנקטעה באמצע: ממלאים את מה שכבר הוזן.
  useEffect(() => {
    UserStorage.getUser().then((user) => {
      if (!user || user.onboardingCompleted) return;
      if (user.addressForm) setChosen(user.addressForm);
      if (user.name) setFirstName(user.name);
      if (user.children.length > 0) setChildrenCount(Math.min(10, user.children.length));
    });
  }, []);

  const choose = (value: AddressForm) => {
    setChosen(value);
    setAddressFormCache(value);
    if (error) setError(null);
  };

  const onContinue = async () => {
    if (!chosen) {
      setError('איך לפנות אליך? יש לבחור אחת משתי האפשרויות למעלה.');
      return;
    }
    const trimmed = firstName.trim();
    if (!trimmed) {
      setError(g('אנא הכנס שם פרטי', 'אנא הכניסי שם פרטי'));
      return;
    }

    setSaving(true);
    const existing = await UserStorage.getUser();
    if (existing && !existing.onboardingCompleted) {
      await UserStorage.saveUser({ ...existing, name: trimmed, addressForm: chosen });
    } else {
      await UserStorage.saveUser(createDefaultUser(trimmed, chosen));
    }
    // כיתוב כפתור "ראיתי" בהתראות והנוסח בצד הנייטיב.
    await changeAddressForm(chosen);
    setSaving(false);

    router.push({
      pathname: '/onboarding/children',
      params: { count: String(childrenCount) },
    });
  };

  return (
    <FormScreen footer={<Button title="המשך" onPress={onContinue} loading={saving} />}>
      <Text style={styles.title}>{g('ספר לנו קצת עליך', 'ספרי לנו קצת עלייך')}</Text>

      <Text style={styles.label}>איך לפנות אליך?</Text>
      <AddressFormPicker value={chosen} onChange={choose} />
      <Text style={styles.hint}>כך ינוסחו המסכים, ההתראות וגם הקול של האזהרה. אפשר לשנות בהגדרות.</Text>

      <TextField
        label="שם פרטי"
        value={firstName}
        onChangeText={(text) => {
          setFirstName(text);
          if (error) setError(null);
        }}
        placeholder={form === 'female' ? 'לדוגמה: נועה' : 'לדוגמה: יונתן'}
      />

      <Stepper label="כמה ילדים במעקב?" value={childrenCount} onChange={setChildrenCount} />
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
    marginBottom: theme.spacing.xl,
  },
  label: {
    fontSize: theme.typography.body,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.xs,
    textAlign: TEXT_RIGHT,
  },
  hint: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: TEXT_RIGHT,
    marginTop: theme.spacing.xs,
    marginBottom: theme.spacing.lg,
  },
  formError: {
    color: theme.colors.danger,
    fontSize: theme.typography.body,
    textAlign: 'center',
    marginTop: theme.spacing.xs,
  },
});
