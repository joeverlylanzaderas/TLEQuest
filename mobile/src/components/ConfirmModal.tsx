// mobile/src/components/ConfirmModal.tsx
// A themed confirmation popup (Sign out?, review reminder…), in the café style:
// a pinned paper ticket with a round icon, the title in the display font, an outline Cancel and a red confirm button.
// It fades in with a small spring and fades out before calling Cancel / Confirm (native driver).
import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, Animated, Easing, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { activeTheme, COLORS, FONT } from '../theme/theme';
import { motionReduced } from './Motion';

interface Props {
  visible: boolean;
  title: React.ReactNode;
  message: string;
  confirmText?: string;
  cancelText?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onConfirm: () => void;
  onCancel: () => void;
}

const SCHOOL = activeTheme === 'school';
const PAGE = SCHOOL ? '#FAF6E8' : COLORS.paper;
const TEXT = SCHOOL ? '#18303D' : COLORS.ink;
const SOFT = SCHOOL ? '#4B6575' : COLORS.body;
const CONFIRM = SCHOOL ? '#1E4D8F' : COLORS.red;
const CONFIRM_LIP = SCHOOL ? '#14336A' : COLORS.redShadow;
const ICON_BG = SCHOOL ? '#DCE6F0' : '#F6D9D2';
const ICON_FG = SCHOOL ? '#1E4D8F' : COLORS.red;

export default function ConfirmModal({
  visible,
  title,
  message,
  confirmText = 'Sign Out',
  cancelText = 'Cancel',
  icon = 'log-out-outline',
  onConfirm,
  onCancel,
}: Props) {
  // stay mounted while the closing animation plays
  const [shown, setShown] = useState(visible);
  const v = useRef(new Animated.Value(0)).current;
  const busy = useRef(false);

  useEffect(() => {
    if (!visible) return;
    busy.current = false;
    setShown(true);
    if (motionReduced()) { v.setValue(1); return; }
    v.setValue(0);
    Animated.spring(v, { toValue: 1, friction: 8, tension: 110, useNativeDriver: true }).start();
  }, [visible, v]);

  // parent closed it without a button (e.g. after confirming elsewhere): just hide
  useEffect(() => { if (!visible && !busy.current) setShown(false); }, [visible]);

  const closeThen = (fn: () => void) => {
    if (busy.current) return;
    busy.current = true;
    const done = () => { setShown(false); fn(); };
    if (motionReduced()) { done(); return; }
    Animated.timing(v, { toValue: 0, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(done);
  };

  return (
    <Modal visible={shown} transparent animationType="none" statusBarTranslucent onRequestClose={() => closeThen(onCancel)}>
      <Animated.View style={[styles.backdrop, { opacity: v }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => closeThen(onCancel)} accessibilityLabel={cancelText} />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.card,
            { transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.93, 1] }) }, { rotate: SCHOOL ? '0deg' : '-0.5deg' }] },
          ]}
        >
          {!SCHOOL ? <View style={styles.pin} /> : null}
          <View style={styles.iconCircle}>
            <Ionicons name={icon} size={28} color={ICON_FG} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <View style={styles.row}>
            <Pressable
              onPress={() => closeThen(onCancel)}
              style={({ pressed }) => [styles.btn, styles.cancelBtn, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={[styles.btnText, { color: TEXT }]} numberOfLines={1} adjustsFontSizeToFit>{cancelText}</Text>
            </Pressable>
            <Pressable
              onPress={() => closeThen(onConfirm)}
              style={({ pressed }) => [styles.btn, styles.confirmBtn, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={[styles.btnText, { color: '#FFFFFF' }]} numberOfLines={1} adjustsFontSizeToFit>{confirmText}</Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,12,8,0.62)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: {
    width: '100%', maxWidth: 360, backgroundColor: PAGE, borderRadius: SCHOOL ? 24 : 6, alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 26, paddingBottom: 18,
    ...(Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } },
      default: { elevation: 14 },
    }) as object),
  },
  pin: {
    position: 'absolute', top: -9, alignSelf: 'center', width: 18, height: 18, borderRadius: 9,
    backgroundColor: COLORS.red, borderBottomWidth: 3, borderBottomColor: COLORS.redShadow,
  },
  iconCircle: {
    width: 60, height: 60, borderRadius: 30, backgroundColor: ICON_BG, borderWidth: 3, borderColor: '#FFFDF7',
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  title: { fontFamily: FONT.display, fontSize: 22, lineHeight: 27, color: TEXT, textAlign: 'center' },
  message: { fontFamily: FONT.body, fontSize: 15, lineHeight: 21, color: SOFT, textAlign: 'center', marginTop: 6 },
  row: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 20 },
  btn: { flex: 1, minHeight: 50, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  cancelBtn: { borderWidth: 2, borderColor: SCHOOL ? TEXT : COLORS.dash },
  confirmBtn: { backgroundColor: CONFIRM, borderBottomWidth: 4, borderBottomColor: CONFIRM_LIP },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
  btnText: { fontFamily: FONT.heavy, fontSize: 15, includeFontPadding: false },
});