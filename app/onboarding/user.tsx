import React, { useEffect, useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { FormScreen } from '../../src/components/FormScreen';
import { TextField } from '../../src/components/TextField';
import { Stepper } from '../../src/components/Stepper';
import { Button } from '../../src/components/Button';
import { AddressFormPicker } from '../../src/components/AddressFormPicker';
import { theme } from '../../src/theme';
import { TEXT_START } from '../../src/i18n/rtl';
import { ScreenIntro } from '../../src/components/ScreenIntro';
import { UserStorage } from '../../src/storage';
import { createDefaultUser } from '../../src/models';
import { AddressForm, getLanguage, setAddressFormCache, t, tg, useAddressForm } from '../../src/i18n';
import { changeAddressForm } from '../../src/services/addressFormService';

/**
 * Onboarding - פרטי הורה (סעיף 7): איך לפנות אליו, שם פרטי, מספר ילדים.
 *
 * בעברית, הפנייה (זכר/נקבה) נשאלת ראשונה, לפני השם, כי כבר המסך הזה פונה
 * להורה (משוב בודקים, 29.12.2026). השאלה עצמה ניטרלית, והמסך מתעדכן מיד.
 * בשאר השפות אין שאלה: הנוסח זהה לכולם.
 *
 * המשתמש נשמר כבר כאן, עם onboardingCompleted=false. כך חזרה מהשלבים
 * הבאים (או סגירת האפליקציה באמצע) לא מאבדת את מה שהוזן, ולא נוצר
 * משתמש כפול. ההגדרה מסומנת כגמורה רק בסוף מסך ההרשאות.
 */
export default function OnboardingUser() {
  const form = useAddressForm();
  const askForm = getLanguage() === 'he';
  const [chosen, setChosen] = useState<AddressForm | null>(askForm ? null : 'male');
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
      setError(t('איך לפנות אליך? יש לבחור אחת משתי האפשרויות.'));
      return;
    }
    const trimmed = firstName.trim();
    if (!trimmed) {
      setError(tg('אנא הכנס שם פרטי', 'אנא הכניסי שם פרטי'));
      return;
    }

    setSaving(true);
    const existing = await UserStorage.getUser();
    if (existing && !existing.onboardingCompleted) {
      await UserStorage.saveUser({ ...existing, name: trimmed, addressForm: chosen });
    } else {
      await UserStorage.saveUser(createDefaultUser(trimmed, chosen));
    }
    // כיתוב כפתור "ראיתי" בהתראות, והנוסח והקול בצד הנייטיב.
    await changeAddressForm(chosen);
    setSaving(false);

    router.push({
      pathname: '/onboarding/children',
      params: { count: String(childrenCount) },
    });
  };

  return (
    <FormScreen footer={<Button title={t('המשך')} onPress={onContinue} loading={saving} />}>
      <ScreenIntro
        icon="person-circle-outline"
        title={tg('ספר לנו קצת עליך', 'ספרי לנו קצת עלייך')}
        subtitle={t('כדי שהאפליקציה תפנה אליך בשם.')}
        step={1}
        steps={4}
      />

      {askForm ? (
        <>
          <Text style={styles.label}>{t('איך לפנות אליך?')}</Text>
          <AddressFormPicker value={chosen} onChange={choose} />
          <Text style={styles.hint}>{t('כך ינוסחו המסכים, ההתראות וגם הקול של האזהרה. אפשר לשנות בהגדרות.')}</Text>
        </>
      ) : null}

      <TextField
        label={t('שם פרטי')}
        value={firstName}
        onChangeText={(text) => {
          setFirstName(text);
          if (error) setError(null);
        }}
        placeholder={form === 'female' ? t('לדוגמה: נועה') : t('לדוגמה: יונתן')}
        error={error}
        autoFocus={!askForm}
      />

      <Stepper label={t('כמה ילדים במעקב?')} value={childrenCount} onChange={setChildrenCount} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.medium,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.xs,
    textAlign: TEXT_START,
  },
  hint: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: TEXT_START,
    marginTop: theme.spacing.xs,
    marginBottom: theme.spacing.lg,
  },
});
