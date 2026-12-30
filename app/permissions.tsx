import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Linking, AppState, PermissionsAndroid, Platform } from 'react-native';
import * as IntentLauncher from 'expo-intent-launcher';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../src/components/Button';
import { Icon, IconName } from '../src/components/Icon';
import { IconBadge } from '../src/components/Card';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { theme } from '../src/theme';
import { TEXT_START } from '../src/i18n/rtl';
import * as locationService from '../src/services/locationService';
import * as vehicleDetection from '../modules/vehicle-detection';
import * as protectionService from '../src/services/protectionService';
import { runProtectionTest, TestItem } from '../src/services/protectionTest';
import {
  displayedStepIndex,
  nextOverride,
  previousStepIndex,
} from '../src/services/permissionSteps';
import { UserStorage } from '../src/storage';
import { trackEvent } from '../src/analytics/analyticsService';
import { AnalyticsEvent } from '../src/analytics/events';
import {
  requestNotificationPermission,
  hasNotificationPermission,
} from '../src/notifications/notificationService';
import { t, tg, useAddressForm } from '../src/i18n';

/**
 * מסך ההרשאות (סעיפים 6, 30).
 *
 * מסביר לפני שמבקש, ומבקש בהדרגה. הסבר לפני בקשה הוא לא רק נימוס -
 * גוגל דורשת אותו במפורש כתנאי לאישור אפליקציה שמבקשת מיקום ברקע.
 */
export default function Permissions() {
  useAddressForm();
  const params = useLocalSearchParams<{ fromOnboarding?: string }>();
  const fromOnboarding = params.fromOnboarding === '1';

  const [foreground, setForeground] = useState(false);
  const [background, setBackground] = useState(false);
  const [needsSettings, setNeedsSettings] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [motion, setMotion] = useState(false);
  const [call, setCall] = useState(false);
  const [fullScreen, setFullScreen] = useState(true);
  const [battery, setBattery] = useState(true);
  const [exactAlarm, setExactAlarm] = useState(true);
  /** איזו בקשה רצה כרגע, או null. לא בוליאני אחד משותף - ראה הערה למטה. */
  const [busyAction, setBusyAction] = useState<string | null>(null);
  /** עד הבדיקה הראשונה כל ההרשאות נראות "חסרות". המסלול המודרך מחכה לה. */
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const snapshot = await locationService.getPermissions();
    setForeground(snapshot.foreground);
    setBackground(snapshot.background);
    setNeedsSettings(snapshot.needsSettingsForBackground);
    setMotion(await vehicleDetection.hasPermission());
    // ההרשאה הזו נבדקה קודם רק אחרי לחיצה על הכפתור, אף פעם לא בפתיחת
    // המסך. התוצאה: הורה שכבר אישר התראות ראה לנצח "אפשר התראות" כאילו
    // לא אישר, והמסך שיקר לו לגבי מצב ההגנה שלו.
    setNotifications(await hasNotificationPermission());
    if (Platform.OS === 'android') {
      try {
        setCall(await PermissionsAndroid.check('android.permission.CALL_PHONE' as never));
      } catch {
        setCall(false);
      }
      setFullScreen(vehicleDetection.canUseFullScreenIntent());
      // "מוגבל" ברקע חוסם גם אפליקציה שפטורה מחיסכון סוללה (סמסונג, 30.12.2026).
      setBattery(vehicleDetection.isIgnoringBatteryOptimizations() && !vehicleDetection.isBackgroundRestricted());
      setExactAlarm(vehicleDetection.canScheduleExactAlarms());
    }
    setLoaded(true);
    // הרשאה שאושרה עכשיו צריכה להפעיל את המעקב עכשיו, לא בפתיחה הבאה של
    // מסך הבית. ראה ensureProtectionRunning.
    await protectionService.ensureProtectionRunning();
  }, []);

  useEffect(() => {
    void refresh();
    // כשההורה חוזר מהגדרות המערכת, בודקים מחדש מה השתנה.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  /**
   * כל כפתור מקבל את המזהה שלו, ולא בוליאני אחד משותף לכולם.
   * עם משתנה משותף, לחיצה על כפתור אחד הדליקה סימן טעינה על ארבעתם
   * ונראתה כמו תקלה.
   */
  const run = async (action: string, fn: () => Promise<unknown>) => {
    setBusyAction(action);
    try {
      await fn();
      await refresh();
    } finally {
      setBusyAction(null);
    }
  };

  const askLocation = () => run('location', locationService.requestForegroundPermission);
  const askBackground = () => run('background', locationService.requestBackgroundPermission);
  const askNotifications = () => run('notifications', requestNotificationPermission);
  const askMotion = () => run('motion', vehicleDetection.requestPermission);
  const askCall = () =>
    run('call', () => PermissionsAndroid.request('android.permission.CALL_PHONE' as never));

  /**
   * מאנדרואיד 14 אפליקציה צריכה אישור ידני כדי להציג מסך מלא מעל מסך
   * הנעילה. אי אפשר לבקש את זה בדיאלוג - רק לשלוח להגדרות.
   */
  const openFullScreenSettings = async () => {
    const pkg = Constants.expoConfig?.android?.package ?? 'com.kidscarsafety.app';
    try {
      await IntentLauncher.startActivityAsync('android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT', {
        data: 'package:' + pkg,
      });
    } catch {
      await Linking.openSettings();
    }
  };

  /**
   * פטור מחיסכון סוללה: חלון מערכת אחד, "לאפשר ללא הגבלה?" ← אפשר.
   *
   * בדיקת שטח בסמסונג: בלי זה ההודעות מגוגל על יציאה מהרכב הגיעו רק כשההורה
   * פתח את האפליקציה - 35 דקות באיחור. הורה לא אמור לחפש את זה בעצמו
   * בהגדרות, ולכן זה חלק מההגדרה הראשונית. אם החלון לא נפתח (יש יצרנים
   * שחוסמים אותו), נופלים לרשימת חיסכון הסוללה, ומשם למסך האפליקציה.
   */
  const askBattery = async () => {
    // "מוגבל" ברקע משנים רק במסך הסוללה של האפליקציה, לא בחלון הפטור.
    if (vehicleDetection.isBackgroundRestricted()) {
      await Linking.openSettings();
      await refresh();
      return;
    }
    const pkg = Constants.expoConfig?.android?.package ?? 'com.kidscarsafety.app';
    try {
      await IntentLauncher.startActivityAsync('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', {
        data: 'package:' + pkg,
      });
    } catch {
      try {
        await IntentLauncher.startActivityAsync('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
      } catch {
        await Linking.openSettings();
      }
    }
    await refresh();
  };
  /**
   * "התראות ותזכורות": בלי האישור הזה האזעקה והשיחה לאיש הקשר מתוזמנות
   * "בערך", ואנדרואיד רשאי לאחר אותן. מאנדרואיד 14 הוא כבוי מראש באפליקציות
   * חדשות, ואפשר רק לשלוח להגדרות - אין חלון אישור.
   */
  const openExactAlarmSettings = async () => {
    const pkg = Constants.expoConfig?.android?.package ?? 'com.kidscarsafety.app';
    try {
      await IntentLauncher.startActivityAsync('android.settings.REQUEST_SCHEDULE_EXACT_ALARM', {
        data: 'package:' + pkg,
      });
    } catch {
      await Linking.openSettings();
    }
    await refresh();
  };

  const isSamsung = (Device.manufacturer ?? '').toLowerCase().includes('samsung');
  const isAndroid = Platform.OS === 'android';

  /**
   * בהגדרה הראשונית: רק כאן ההגדרה מסומנת כגמורה (קודם זה קרה כבר במסך
   * הילדים, ואז חזרה אחורה או סגירה באמצע השאירו הגדרה "גמורה" חלקית).
   * dismissAll לפני המעבר לבית, כדי שכפתור החזרה של הטלפון במסך הבית לא
   * יחזיר להגדרה.
   */
  const done = async () => {
    if (!fromOnboarding) {
      router.replace('/settings');
      return;
    }
    const user = await UserStorage.updateUser({ onboardingCompleted: true });
    trackEvent(AnalyticsEvent.ONBOARDING_COMPLETED);
    user?.children.forEach((c) => trackEvent(AnalyticsEvent.CHILD_ADDED, { age: c.age }));
    if (router.canDismiss()) router.dismissAll();
    router.replace('/home');
  };

  /**
   * כל ההרשאות כרשימה אחת, לשני התצוגות: הרשימה (מההגדרות) והמסלול
   * המודרך (בהגדרה הראשונית). הסדר חשוב: מיקום ברקע אפשר לבקש רק אחרי מיקום.
   */
  const steps: Step[] = [
    {
      key: 'location',
      icon: 'location' as const,
      title: t('מיקום'),
      granted: foreground,
      description: t('מאפשר לזהות מתי נסיעה מתחילה ומתי היא נעצרת.'),
      actionTitle: tg('אפשר מיקום', 'אפשרי מיקום'),
      onAction: askLocation,
    },
    {
      key: 'background',
      icon: 'moon' as const,
      title: t('מיקום ברקע'),
      granted: background,
      description: t('בלעדיו ההגנה תעבוד רק כשהאפליקציה פתוחה על המסך.'),
      hint:
        needsSettings && !background
          ? t('במכשיר שלך צריך לבחור "אפשר תמיד" בהגדרות המערכת. אנדרואיד לא מאפשר לבקש את זה מתוך האפליקציה.')
          : undefined,
      actionTitle: needsSettings ? tg('פתח הגדרות', 'פתחי הגדרות') : tg('אפשר מיקום ברקע', 'אפשרי מיקום ברקע'),
      onAction: needsSettings ? () => void Linking.openSettings() : askBackground,
    },
    {
      key: 'notifications',
      icon: 'notifications' as const,
      title: t('התראות'),
      granted: notifications,
      description: t('בלעדיהן המערכת יכולה לזהות שיצאת מהרכב, ופשוט לא להגיע אליך.'),
      actionTitle: tg('אפשר התראות', 'אפשרי התראות'),
      onAction: askNotifications,
    },
    ...(vehicleDetection.isSupported()
      ? [
          {
            key: 'motion',
            icon: 'car-sport' as const,
            title: t('זיהוי תנועה'),
            granted: motion,
            description: t('מזהה כניסה ויציאה מהרכב בלי להשתמש ב-GPS. חוסך סוללה ומדויק יותר.'),
            actionTitle: tg('אפשר זיהוי תנועה', 'אפשרי זיהוי תנועה'),
            onAction: askMotion,
          },
        ]
      : []),
    ...(isAndroid
      ? [
          {
            key: 'call',
            icon: 'call' as const,
            title: t('חיוג לאיש קשר'),
            granted: call,
            description:
              tg(
                'אם לא תאשר שראית את ההתראות תוך ארבע דקות, האפליקציה תתקשר לאיש הקשר שלך. בלי ההרשאה היא תוכל רק לפתוח את מסך החיוג.',
                'אם לא תאשרי שראית את ההתראות תוך ארבע דקות, האפליקציה תתקשר לאיש הקשר שלך. בלי ההרשאה היא תוכל רק לפתוח את מסך החיוג.'
              ),
            actionTitle: tg('אפשר חיוג', 'אפשרי חיוג'),
            onAction: askCall,
          },
          {
            key: 'battery',
            icon: 'battery-charging' as const,
            title: t('פעולה ברקע ללא הגבלה'),
            granted: battery,
            description:
              t('חיסכון הסוללה של הטלפון עלול להרדים את האפליקציה ולעכב את האזהרה בדקות ארוכות. אישור אחד מונע את זה. ההשפעה על הסוללה קטנה.'),
            hint: isSamsung
              ? t('בסמסונג כדאי לוודא גם שהאפליקציה לא מופיעה ברשימת "אפליקציות במצב שינה" (הגדרות ← טיפול בסוללה ובמכשיר ← סוללה ← הגבלות שימוש ברקע).')
              : undefined,
            hintAfterAction: true,
            actionTitle: tg('אפשר', 'אפשרי'),
            onAction: askBattery,
          },
          {
            key: 'exactAlarm',
            icon: 'alarm' as const,
            title: t('אזעקה בזמן מדויק'),
            granted: exactAlarm,
            onlyWhenMissing: true,
            description:
              tg(
                'בלי האישור הזה הטלפון רשאי לאחר את האזעקה ואת השיחה לאיש הקשר. בהגדרות שייפתחו, הדלק את "התראות ותזכורות".',
                'בלי האישור הזה הטלפון רשאי לאחר את האזעקה ואת השיחה לאיש הקשר. בהגדרות שייפתחו, הדליקי את "התראות ותזכורות".'
              ),
            actionTitle: tg('פתח הגדרות', 'פתחי הגדרות'),
            onAction: openExactAlarmSettings,
          },
          {
            key: 'fullScreen',
            icon: 'phone-portrait-outline' as const,
            title: t('מסך מלא מעל הנעילה'),
            granted: fullScreen,
            onlyWhenMissing: true,
            description:
              t('מאפשר להציג את הספירה לאחור לפני השיחה גם כשהטלפון נעול, כמו שעון מעורר. צריך להפעיל ידנית בהגדרות.'),
            actionTitle: tg('פתח הגדרות', 'פתחי הגדרות'),
            onAction: openFullScreenSettings,
          },
        ]
      : []),
  ];

  /**
   * "הכל תקין" חייב לכלול התראות.
   *
   * קודם נבדקו כאן רק הרשאות המיקום, והמסך היה מציג "מצוין, ממשיכים"
   * גם להורה שחסם התראות לגמרי. זו הטעיה במוצר בטיחות: בלי התראות
   * המערכת יכולה לזהות הכל מצוין ופשוט לא להגיע אליו. גם זיהוי התנועה
   * נכלל, כי באנדרואיד הוא הסיגנל הראשי.
   */
  const allGood = steps.every((s) => s.granted);

  if (fromOnboarding) {
    return loaded ? (
      <PermissionWizard steps={steps} busyAction={busyAction} allGood={allGood} onDone={done} />
    ) : (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']} />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader fallback="/settings" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('כדי שההגנה תעבוד')}</Text>
        <Text style={styles.intro}>
          {t('כדי שההגנה תעבוד גם כשהאפליקציה אינה פתוחה, אנחנו משתמשים במיקום ברקע. המיקום נשמר במכשיר שלך בלבד ואינו נשלח לשום מקום.')}
        </Text>

        {steps
          .filter((s) => !s.onlyWhenMissing || !s.granted)
          .map((s, i) => (
            <Item key={s.key} step={s} busy={busyAction === s.key} primary={i === 0} />
          ))}

        {!allGood ? (
          <View style={styles.limitedBox}>
            <Text style={styles.limitedText}>
              {t('כל עוד ההרשאות חסרות, ההגנה האוטומטית מוגבלת. תמיד אפשר להשתמש במצב הידני — "התחל נסיעה" ו"סיים נסיעה" — שעובד בלי שום הרשאת מיקום.')}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Button title={allGood ? t('מצוין, ממשיכים') : t('המשך בינתיים')} onPress={done} />
      </View>
    </SafeAreaView>
  );
}

interface Step {
  key: string;
  icon: IconName;
  title: string;
  description: string;
  granted: boolean;
  actionTitle: string;
  onAction: () => void | Promise<unknown>;
  hint?: string;
  /** ההערה מוצגת אחרי הכפתור ולא לפניו (בסמסונג: "וגם תבדוק..."). */
  hintAfterAction?: boolean;
  /** ברשימה: מוצג רק כשחסר (רוב הטלפונים מאשרים אותו מראש). */
  onlyWhenMissing?: boolean;
}

/**
 * ההגדרה הראשונית: שלב אחד בכל פעם, עם פס התקדמות.
 * אישור מעביר לשלב הבא לבד (המסך בודק מחדש כשחוזרים מחלון ההרשאה).
 * "דלג" לא מסתיר את הבעיה: בסוף מוצגת רשימת מה שחסר.
 */
function PermissionWizard({
  steps,
  busyAction,
  allGood,
  onDone,
}: {
  steps: Step[];
  busyAction: string | null;
  allGood: boolean;
  onDone: () => void;
}) {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [testing, setTesting] = useState(false);
  const [testItems, setTestItems] = useState<TestItem[] | null>(null);
  /** שלב שההורה חזר אליו ב"חזרה". ראה displayedStepIndex. */
  const [override, setOverride] = useState<number | null>(null);
  const index = displayedStepIndex(steps, skipped, override);

  /** "חזרה": לשלב הקודם, ומהשלב הראשון - למסך איש הקשר. */
  const goBack = () => {
    const prev = previousStepIndex(index, steps.length);
    if (prev === null) {
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/settings/emergency-contact', params: { fromOnboarding: '1' } });
      return;
    }
    setOverride(prev);
  };
  const header = <ScreenHeader backLabel={t('חזרה')} onBack={goBack} />;

  if (index === -1) {
    const missing = steps.filter((s) => !s.granted);
    const problems = testItems?.filter((t) => !t.ok) ?? [];
    const runTest = async () => {
      setTesting(true);
      try {
        setTestItems(await runProtectionTest());
      } finally {
        setTesting(false);
      }
    };
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {header}
        <ScrollView contentContainerStyle={styles.wizardContent}>
          <IconBadge
            name={allGood ? 'checkmark' : 'ellipsis-horizontal'}
            color={theme.colors.textOnPrimary}
            background={allGood ? theme.colors.success : theme.colors.warning}
            size={80}
            halo
          />
          <View style={styles.wizardGap} />
          <Text style={styles.title}>{allGood ? t('הכל מוכן!') : t('כמעט מוכן')}</Text>
          {allGood ? (
            <Text style={styles.wizardBody}>{t('ההגנה האוטומטית פעילה. אין צורך להפעיל נסיעה בכל פעם.')}</Text>
          ) : (
            <>
              <Text style={styles.wizardBody}>
                {t('חסר עדיין: {list}. בלי זה ההגנה האוטומטית מוגבלת. אפשר להשלים בכל רגע מההגדרות ← הרשאות.', {
                  list: missing.map((s) => s.title).join(', '),
                })}
              </Text>
              <Button
                title={t('חזרה לשלבים שחסרים')}
                variant="secondary"
                onPress={() => {
                  setOverride(null);
                  setSkipped(new Set());
                }}
              />
            </>
          )}

          <View style={styles.testBox}>
            <Text style={styles.testTitle}>{t('רוצה לשמוע איך נשמעת האזעקה?')}</Text>
            <Text style={styles.testBody}>
              {t('כדאי לדעת לזהות אותה. זו בדיקה בלבד: היא לא מתקשרת לאף אחד.')}
            </Text>
            <Button title={t('השמע אזעקת בדיקה')} icon="notifications" variant="secondary" onPress={runTest} loading={testing} />
            {testItems ? (
              <Text style={[styles.testResult, problems.length > 0 ? styles.testResultBad : null]}>
                {problems.length === 0
                  ? t('הבדיקה עברה. אם שמעת את האזעקה, הכל עובד.')
                  : t('נמצאו {n} דברים שעלולים לחסום אזהרה: {list} פרטים ותיקון: הגדרות ← בדוק את ההגנה.', {
                      n: problems.length,
                      list: problems.map((p) => p.text).join(' '),
                    })}
              </Text>
            ) : null}
          </View>
        </ScrollView>
        <View style={styles.footer}>
          <Button title={t('סיום')} onPress={onDone} />
        </View>
      </SafeAreaView>
    );
  }

  const step = steps[index];
  const forward = (nextSkipped: ReadonlySet<string>) => setOverride(nextOverride(index, steps, nextSkipped));
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {header}
      <View style={styles.progressWrap}>
        <Text style={styles.progressText}>
          {t('שלב {step} מתוך {steps}', { step: index + 1, steps: steps.length })}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${(index / steps.length) * 100}%` }]} />
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.wizardContent}>
        <IconBadge
          name={step.granted ? 'checkmark' : step.icon}
          color={step.granted ? theme.colors.success : theme.colors.primary}
          background={step.granted ? theme.colors.successSoft : theme.colors.primarySoft}
          size={88}
          halo
        />
        <View style={styles.wizardGap} />
        <Text style={styles.title}>{step.title}</Text>
        <Text style={styles.wizardBody}>{step.description}</Text>
        {step.granted ? <Text style={styles.wizardGranted}>{t('ההרשאה הזו כבר ניתנה.')}</Text> : null}
        {index === 0 ? (
          <Text style={styles.wizardPrivacy}>{t('המיקום נשמר במכשיר שלך בלבד ואינו נשלח לשום מקום.')}</Text>
        ) : null}
        {step.hint ? <Text style={styles.hint}>{step.hint}</Text> : null}
      </ScrollView>
      <View style={styles.footer}>
        {step.granted ? (
          // שלב שההורה חזר אליו ב"חזרה" וכבר אושר.
          <Button title={t('הבא')} onPress={() => forward(skipped)} />
        ) : (
          <>
            <Button
              title={step.actionTitle}
              onPress={() => {
                // אחרי אישור האשף ממשיך לבד לשלב החסר הבא. שלב שדולג קודם
                // וההורה חזר אליו - כבר לא "דולג".
                setOverride(null);
                if (skipped.has(step.key)) {
                  setSkipped(new Set([...skipped].filter((k) => k !== step.key)));
                }
                return step.onAction();
              }}
              loading={busyAction === step.key}
            />
            <Button
              title={tg('דלג בינתיים', 'דלגי בינתיים')}
              variant="ghost"
              onPress={() => {
                const nextSkipped = new Set([...skipped, step.key]);
                setSkipped(nextSkipped);
                forward(nextSkipped);
              }}
              style={styles.skipButton}
            />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

function Item({ step, busy, primary }: { step: Step; busy: boolean; primary: boolean }) {
  const hint = step.hint ? <Text style={styles.hint}>{step.hint}</Text> : null;
  return (
    <View style={styles.item}>
      <View style={styles.itemHeader}>
        <IconBadge
          name={step.icon}
          color={step.granted ? theme.colors.success : theme.colors.primary}
          background={step.granted ? theme.colors.successSoft : theme.colors.primarySoft}
          size={40}
        />
        <Text style={styles.itemTitle}>{step.title}</Text>
        {step.granted ? (
          <View style={styles.grantedPill}>
            <Icon name="checkmark" size={14} color={theme.colors.success} />
            <Text style={styles.grantedText}>{t('ניתנה')}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.itemDescription}>{step.description}</Text>
      {step.granted ? null : (
        <>
          {step.hintAfterAction ? null : hint}
          <Button
            title={step.actionTitle}
            variant={primary ? 'primary' : 'secondary'}
            onPress={step.onAction}
            loading={busy}
          />
          {step.hintAfterAction ? hint : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg },
  title: {
    fontSize: theme.typography.title,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
  },
  intro: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: TEXT_START,
    lineHeight: 24,
    marginBottom: theme.spacing.lg,
  },
  item: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    ...theme.shadows.card,
  },
  itemTitle: {
    flex: 1,
    fontSize: theme.typography.subtitle - 1,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
  },
  itemDescription: {
    fontSize: theme.typography.caption + 1,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: TEXT_START,
    marginTop: theme.spacing.sm,
    marginBottom: theme.spacing.md,
    lineHeight: 20,
  },
  grantedText: {
    fontSize: theme.typography.caption,
    color: theme.colors.success,
    fontFamily: theme.fonts.semibold,
  },
  hint: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.warning,
    textAlign: TEXT_START,
    marginBottom: theme.spacing.sm,
    lineHeight: 20,
  },
  limitedBox: {
    backgroundColor: theme.colors.warningSoft,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  limitedText: {
    fontSize: theme.typography.caption + 1,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
    lineHeight: 20,
  },
  footer: { padding: theme.spacing.lg },
  skipButton: { marginTop: theme.spacing.sm },
  progressWrap: { paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.lg },
  progressText: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.xs,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.border,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  progressFill: { height: 6, backgroundColor: theme.colors.primary, borderRadius: 3 },
  wizardContent: { padding: theme.spacing.lg, flexGrow: 1, justifyContent: 'center' },
  wizardGap: { height: theme.spacing.lg },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md },
  grantedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: theme.colors.successSoft,
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 4,
  },
  wizardIcon: { fontSize: 64, fontFamily: theme.fonts.regular, textAlign: 'center', marginBottom: theme.spacing.md },
  wizardBody: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: theme.spacing.md,
  },
  wizardGranted: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.semibold,
    color: theme.colors.success,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
  },
  wizardPrivacy: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
  },
  testBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md,
    marginTop: theme.spacing.lg,
    ...theme.shadows.card,
  },
  testTitle: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  testBody: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: theme.spacing.xs,
    marginBottom: theme.spacing.sm,
  },
  testResult: {
    fontSize: theme.typography.caption,
    fontFamily: theme.fonts.regular,
    color: theme.colors.success,
    textAlign: 'center',
    marginTop: theme.spacing.sm,
    lineHeight: 20,
  },
  testResultBad: { color: theme.colors.warning },
});
