// mobile/src/components/AlertHost.tsx
// Turns every plain Android/iOS Alert.alert(...) in the app into one themed popup,
// so "Missing info", "Delete Step", "Check the dates"... all look the same and match the app.
// Nothing else has to change: screens keep calling Alert.alert(title, message, buttons).
// Mount <AlertHost /> once, in app/_layout.tsx.
//
// Café look: a pinned paper ticket with a round icon, the title in the display font, café buttons
// (tablecloth red with a darker lip, an outline for Cancel). Opens with a fade + spring, closes with a
// fade + small drop, all on the native driver.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, AlertButton, Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { activeTheme, COLORS, FONT } from '../theme/theme';
import { Pop, motionReduced } from './Motion';

type Kind = 'warning' | 'danger' | 'error' | 'success' | 'info';

interface Req {
  title: string;
  message?: string;
  buttons: AlertButton[];
}

const SCHOOL = activeTheme === 'school';
const PAGE = SCHOOL ? '#FAF6E8' : COLORS.paper;
const TEXT = SCHOOL ? '#18303D' : COLORS.ink;
const SOFT = SCHOOL ? '#4B6575' : COLORS.body;
const PRIMARY = SCHOOL ? '#1E4D8F' : COLORS.red;
const PRIMARY_LIP = SCHOOL ? '#14336A' : COLORS.redShadow;
const DANGER = SCHOOL ? '#B3261E' : '#8A2A22';
const DANGER_LIP = SCHOOL ? '#7F1A15' : '#5A1712';

const KINDS: Record<Kind, { icon: keyof typeof Ionicons.glyphMap; bg: string; fg: string }> = {
  warning: { icon: 'alert', bg: '#F9E4BE', fg: COLORS.flagged },
  danger: { icon: 'trash', bg: '#F6D9D2', fg: COLORS.red },
  error: { icon: 'close-circle', bg: '#F6D9D2', fg: COLORS.red },
  success: { icon: 'checkmark-circle', bg: '#D7EBDD', fg: COLORS.greenText },
  info: { icon: 'information-circle', bg: '#DCE6F0', fg: COLORS.blue },
};

function pickKind(req: Req): Kind {
  if (req.buttons.some((b) => b.style === 'destructive')) return 'danger';
  const t = req.title.toLowerCase();
  if (/success|published|saved|updated|done/.test(t)) return 'success';
  if (/error|could not|failed|invalid|wrong/.test(t)) return 'error';
  if (/missing|needed|no \w+|nothing|check|not published|permission|required|discard|note/.test(t)) return 'warning';
  return 'info';
}

export default function AlertHost() {
  const [queue, setQueue] = useState<Req[]>([]);
  const original = useRef(Alert.alert);
  const { width } = useWindowDimensions();
  const k = Math.max(0.9, Math.min(width / 390, 1.15));
  const s = (v: number) => Math.round(v * k);

  useEffect(() => {
    const orig = Alert.alert;
    original.current = orig;
    Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
      setQueue((q) => [
        ...q,
        { title, message, buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }] },
      ]);
    };
    return () => {
      Alert.alert = orig;
    };
  }, []);

  const current = queue[0] ?? null;
  const scale = useRef(new Animated.Value(0.92)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const drop = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);

  useEffect(() => {
    if (!current) return;
    closing.current = false;
    drop.setValue(0);
    if (motionReduced()) { scale.setValue(1); fade.setValue(1); return; }
    scale.setValue(0.92);
    fade.setValue(0);
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 170, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 7, tension: 120, useNativeDriver: true }),
    ]).start();
  }, [current, fade, scale, drop]);

  const close = useCallback((button?: AlertButton) => {
    if (closing.current) return; // ignore double taps while it closes
    closing.current = true;
    const done = () => {
      setQueue((q) => q.slice(1));
      setTimeout(() => button?.onPress?.(), 0); // run the button's action after the popup is gone
    };
    if (motionReduced()) { done(); return; }
    Animated.parallel([
      Animated.timing(fade, { toValue: 0, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(drop, { toValue: 1, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start(done);
  }, [fade, drop]);

  if (!current) return null;
  const kind = KINDS[pickKind(current)];
  const buttons = current.buttons.slice(0, 3);
  const cancelBtn = buttons.find((b) => b.style === 'cancel');
  const stacked = buttons.length > 2;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => close(cancelBtn)}>
      <Animated.View style={[styles.backdrop, { opacity: fade, padding: s(24) }]}>
        <Animated.View
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[
            styles.card,
            { paddingHorizontal: s(20), paddingTop: s(26), paddingBottom: s(18) },
            { transform: [{ scale }, { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }) }, { rotate: '-0.5deg' }] },
          ]}
        >
          {!SCHOOL ? <View style={styles.pin} /> : null}
          <Pop style={[styles.iconCircle, { width: s(60), height: s(60), borderRadius: s(30), backgroundColor: kind.bg, marginBottom: s(12) }]}>
            <Ionicons name={kind.icon} size={s(28)} color={kind.fg} />
          </Pop>
          <Text style={[styles.title, { fontSize: s(21), lineHeight: s(26) }]}>{current.title}</Text>
          {current.message ? <Text style={[styles.message, { fontSize: s(15), lineHeight: s(21), marginTop: s(8) }]}>{current.message}</Text> : null}

          <View style={[styles.buttons, { marginTop: s(20), gap: s(10) }, stacked && { flexDirection: 'column' }]}>
            {buttons.map((b, i) => {
              const isCancel = b.style === 'cancel';
              const isDanger = b.style === 'destructive';
              const label = !b.text || b.text === 'OK' ? 'Got it' : b.text;
              return (
                <Pressable
                  key={i}
                  onPress={() => close(b)}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.btn,
                    { minHeight: Math.max(48, s(50)) },
                    stacked ? { alignSelf: 'stretch' } : { flex: 1 },
                    isCancel
                      ? styles.btnOutline
                      : { backgroundColor: isDanger ? DANGER : PRIMARY, borderBottomWidth: 4, borderBottomColor: isDanger ? DANGER_LIP : PRIMARY_LIP },
                    pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
                  ]}
                >
                  <Text style={[styles.btnText, { fontSize: s(15) }, isCancel && { color: TEXT }]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,12,8,0.62)', alignItems: 'center', justifyContent: 'center' },
  card: {
    width: '100%', maxWidth: 360, backgroundColor: PAGE, borderRadius: SCHOOL ? 26 : 6, alignItems: 'center',
    ...(Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } },
      default: { elevation: 14 },
    }) as object),
  },
  pin: {
    position: 'absolute', top: -9, alignSelf: 'center', width: 18, height: 18, borderRadius: 9,
    backgroundColor: COLORS.red, borderBottomWidth: 3, borderBottomColor: COLORS.redShadow,
  },
  iconCircle: { alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFFDF7' },
  title: { fontFamily: FONT.display, color: TEXT, textAlign: 'center' },
  message: { fontFamily: FONT.body, color: SOFT, textAlign: 'center' },
  buttons: { flexDirection: 'row', alignSelf: 'stretch' },
  btn: { borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  btnOutline: { borderWidth: 2, borderColor: SCHOOL ? TEXT : COLORS.dash, backgroundColor: 'transparent' },
  btnText: { fontFamily: FONT.heavy, color: '#FFFFFF', includeFontPadding: false },
});