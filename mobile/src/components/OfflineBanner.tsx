// mobile/src/components/OfflineBanner.tsx
// A small floating note at the top of the screen. It only shows when there is
// no signal, or when submissions are waiting on the phone to be sent.
//
// Easy to notice: no signal = bright tablecloth-red pill, only waiting submissions = bright gold pill,
// both with a cream edge and a status icon in a white circle.
// It slides down + fades in when needed and slides back up when the signal returns
// (the last message stays on it while it leaves). Native driver only; no movement with reduce motion.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetworkStatus } from '../utils/networkStatus';
import { motionReduced } from './Motion';
import { COLORS, FONT } from '../theme/theme';

function ageText(savedAt: number): string {
  const minutes = Math.max(1, Math.round((Date.now() - savedAt) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export default function OfflineBanner() {
  const { offline, cachedAt, pending } = useNetworkStatus();
  const insets = useSafeAreaInsets();
  const show = offline || pending > 0;

  const waiting = pending > 0 ? `${pending} submission${pending > 1 ? 's' : ''} waiting to be sent.` : '';
  let message: string;
  if (offline && cachedAt) message = `No signal. Showing saved data (${ageText(cachedAt)}). ${waiting}`.trim();
  else if (offline) message = `No signal. Please check your connection. ${waiting}`.trim();
  else message = waiting;

  // keep the last message (and icon) while the banner animates away
  const [shown, setShown] = useState<{ message: string; offline: boolean } | null>(show ? { message, offline } : null);
  useEffect(() => {
    if (show) setShown({ message, offline });
  }, [show, message, offline]);

  const v = useRef(new Animated.Value(show ? 1 : 0)).current;
  useEffect(() => {
    if (motionReduced()) {
      v.setValue(show ? 1 : 0);
      if (!show) setShown(null);
      return;
    }
    const a = show
      ? Animated.spring(v, { toValue: 1, friction: 8, tension: 90, useNativeDriver: true })
      : Animated.timing(v, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true });
    a.start(({ finished }) => { if (finished && !show) setShown(null); });
    return () => a.stop();
  }, [show, v]);

  if (!shown) return null;

  const icon = shown.offline ? 'cloud-offline' : 'cloud-upload';
  const tone = shown.offline
    ? { bg: COLORS.red, fg: '#FFFFFF', iconFg: COLORS.red }
    : { bg: COLORS.goldLight, fg: COLORS.ink, iconFg: COLORS.goldDark };

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        styles.wrap,
        {
          top: insets.top + 6,
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }],
        },
      ]}
    >
      <View style={[styles.pill, { backgroundColor: tone.bg }]}>
        <View style={styles.iconDot}>
          <Ionicons name={icon} size={15} color={tone.iconFg} />
        </View>
        <Text style={[styles.text, { color: tone.fg }]}>{shown.message}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 999, elevation: 999 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '92%',
    borderWidth: 2, borderColor: '#FFFDF7', borderRadius: 999,
    paddingLeft: 6, paddingRight: 14, paddingVertical: 6,
    ...(Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
      default: { elevation: 8 },
    }) as object),
  },
  iconDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  text: { flexShrink: 1, fontFamily: FONT.heavy, fontSize: 13, lineHeight: 18 },
});