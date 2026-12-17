import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Modal, ScrollView, PermissionsAndroid, Platform, Linking } from 'react-native';
import { theme } from '../theme';
import { TEXT_START } from '../i18n/rtl';
import { Card } from './Card';
import { Button } from './Button';
import { Icon } from './Icon';
import * as vehicleDetection from '../../modules/vehicle-detection';
import type { CarDevice } from '../../modules/vehicle-detection';
import { t } from '../i18n';

/**
 * "הרכב שלי בבלוטות'" (החלטת הבעלים 29.11). תוספת רשות: ניתוק הטלפון מהרכב
 * (כיבוי מנוע) מזהיר תוך שניות, במקום כ-5 דקות של גוגל. בלי רכב שנבחר הכל
 * עובד כמו קודם. ראה CarBluetoothReceiver.kt.
 */
export function CarBluetoothCard() {
  const [cars, setCars] = useState<CarDevice[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [paired, setPaired] = useState<CarDevice[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [denied, setDenied] = useState(false);

  const refresh = useCallback(() => setCars(vehicleDetection.getCarDevices()), []);
  useEffect(refresh, [refresh]);

  if (Platform.OS !== 'android' || !vehicleDetection.isSupported()) return null;

  const openPicker = async () => {
    setDenied(false);
    if (Number(Platform.Version) >= 31) {
      const result = await PermissionsAndroid.request('android.permission.BLUETOOTH_CONNECT' as never);
      if (result !== PermissionsAndroid.RESULTS.GRANTED) {
        setDenied(true);
        return;
      }
    }
    setPaired(vehicleDetection.getPairedDevices());
    setSelected(new Set(cars.map((c) => c.address)));
    setPickerOpen(true);
  };

  const toggle = (address: string) => {
    const next = new Set(selected);
    if (next.has(address)) next.delete(address);
    else next.add(address);
    setSelected(next);
  };

  const save = () => {
    vehicleDetection.setCarDevices(paired.filter((d) => selected.has(d.address)));
    setPickerOpen(false);
    refresh();
  };

  return (
    <Card title={t("הרכב שלי בבלוטות'")} icon="bluetooth">
      <Text style={styles.body}>
        {t('כשהטלפון מתנתק מהרכב (כיבוי המנוע), האזהרה מגיעה תוך שניות, במקום אחרי כמה דקות. רשות: בלי זה ההגנה עובדת כרגיל.')}
      </Text>

      {cars.length > 0 ? (
        <View style={styles.cars}>
          {cars.map((c) => (
            <View key={c.address} style={styles.carRow}>
              <Icon name="car-sport" size={20} color={theme.colors.success} />
              <Text style={styles.carName}>{c.name}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {denied ? (
        <Pressable onPress={() => Linking.openSettings()} style={styles.denied} accessibilityRole="button">
          <Icon name="alert-circle" size={18} color={theme.colors.warning} />
          <Text style={styles.deniedText}>
            {t('צריך לאשר "מכשירים בקרבת מקום". לחץ כאן לפתיחת ההגדרות.')}
          </Text>
        </Pressable>
      ) : null}

      <Button
        title={cars.length > 0 ? t('שנה רכב') : t('בחר את הרכב')}
        icon="bluetooth"
        variant="secondary"
        onPress={openPicker}
      />

      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{t('איזה מכשיר הוא הרכב?')}</Text>
            <Text style={styles.sheetBody}>
              {t('אלה המכשירים שהטלפון כבר מכיר. אם הרכב לא ברשימה, חבר אותו פעם אחת לטלפון ונסה שוב.')}
            </Text>
            <ScrollView style={styles.list}>
              {paired.length === 0 ? (
                <Text style={styles.empty}>{t('אין מכשירים מוכרים.')}</Text>
              ) : (
                paired.map((d) => {
                  const on = selected.has(d.address);
                  return (
                    <Pressable
                      key={d.address}
                      onPress={() => toggle(d.address)}
                      style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && { opacity: 0.7 }]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={d.name}
                    >
                      <Icon
                        name={on ? 'checkmark-circle' : 'ellipse-outline'}
                        size={22}
                        color={on ? theme.colors.primary : theme.colors.textMuted}
                      />
                      <Text style={styles.optionText}>{d.name}</Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
            <Button title={t('שמור')} onPress={save} />
            <Button title={t('ביטול')} variant="ghost" onPress={() => setPickerOpen(false)} />
          </View>
        </View>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  body: {
    fontSize: theme.typography.caption + 1,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: TEXT_START,
    lineHeight: 20,
    marginBottom: theme.spacing.md,
  },
  cars: { marginBottom: theme.spacing.md, gap: theme.spacing.sm },
  carRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.successSoft,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm + 4,
  },
  carName: {
    flex: 1,
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.semibold,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
  },
  denied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.warningSoft,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm + 4,
    marginBottom: theme.spacing.md,
  },
  deniedText: {
    flex: 1,
    fontSize: theme.typography.caption + 1,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
  },
  overlay: { flex: 1, backgroundColor: theme.colors.overlay, justifyContent: 'center', padding: theme.spacing.lg },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.lg,
    maxHeight: '85%',
    gap: theme.spacing.sm,
    ...theme.shadows.raised,
  },
  sheetTitle: {
    fontSize: theme.typography.subtitle,
    fontFamily: theme.fonts.bold,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  sheetBody: {
    fontSize: theme.typography.caption + 1,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  list: { maxHeight: 320, marginVertical: theme.spacing.sm },
  empty: {
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.regular,
    color: theme.colors.textMuted,
    textAlign: 'center',
    paddingVertical: theme.spacing.lg,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    minHeight: 52,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.md,
    marginBottom: theme.spacing.xs,
    backgroundColor: theme.colors.surfaceMuted,
  },
  optionOn: { backgroundColor: theme.colors.primarySoft },
  optionText: {
    flex: 1,
    fontSize: theme.typography.body,
    fontFamily: theme.fonts.medium,
    color: theme.colors.textPrimary,
    textAlign: TEXT_START,
  },
});
