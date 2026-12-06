// mobile/app/(student)/join-class.tsx
// "Join a class" in the café style: Mateo holds out his hand, a chalkboard asks for the invite code,
// the code is typed on a paper slip in big letters, and a red "Join class" button sends it.
// Wrong code: the board shakes and the error is chalked in pink.
import React, { useEffect, useState } from 'react';
import {
  Animated, View, Text, TextInput, StyleSheet, ActivityIndicator, ScrollView, Image, Pressable, useWindowDimensions, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { useToast } from '../../src/components/Toast';
import KeyboardSafe from '../../src/components/KeyboardSafe';
import { FadeIn, PressableScale, useShake } from '../../src/components/Motion';
import { joinClass } from '../../src/api/classrooms';
import { refreshClasses, selectClass } from '../../src/utils/selectedClass';
import { CAFE_BG } from '../../src/components/CafeLoader';
import { MATEO } from '../../src/components/MateoPoses';
import { COLORS, FONT } from '../../src/theme/theme';

const MAX_CONTENT_W = 520;

const shadow = (o: number, r: number, y: number, e: number) =>
  Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: o, shadowRadius: r, shadowOffset: { width: 0, height: y } },
    default: { elevation: e },
  }) as object;

export default function JoinClassScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.2));
  const s = (v: number) => Math.round(v * k);
  const pad = s(16);

  const [code, setCode] = useState('');
  const [focused, setFocused] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState('');
  const { shakeStyle, shake } = useShake();
  useEffect(() => { if (error) shake(); }, [error]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleJoin() {
    const value = code.trim().toUpperCase();
    if (!value) {
      setError('Please enter the invite code.');
      return;
    }
    setError('');
    setIsJoining(true);
    try {
      const enrollment = await joinClass(value);
      if (user) {
        await refreshClasses(user.id);
        if (enrollment?.class_obj) await selectClass(enrollment.class_obj);
      }
      toast.success('You joined the class.');
      router.replace('/(student)/class-group' as any);
    } catch (e: any) {
      setError(
        e?.response?.data?.detail ||
        e?.response?.data?.non_field_errors?.[0] ||
        e?.response?.data?.invite_code?.[0] ||
        'Could not join the class. Check the code and try again.',
      );
    } finally {
      setIsJoining(false);
    }
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/(student)/(tabs)/home' as any));
  const mateoH = Math.round(Math.min(winH * 0.24, s(190)));

  return (
    <View style={styles.screen}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image source={CAFE_BG} resizeMode="cover" style={{ width: winW, height: winH }} fadeDuration={0} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(36,22,14,0.7)' }]} />
      </View>

      <KeyboardSafe style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ alignItems: 'center', paddingTop: insets.top + s(8), paddingBottom: insets.bottom + s(40) }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: contentW, paddingHorizontal: pad }}>
            {/* header */}
            <View style={[styles.row, { gap: s(12) }]}>
              <PressableScale
                onPress={goBack}
                scaleTo={0.9}
                disabled={isJoining}
                style={[styles.backBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)), borderRadius: Math.max(22, s(22)) }]}
                accessibilityRole="button"
                accessibilityLabel="Back"
              >
                <Ionicons name="chevron-back" size={s(22)} color={COLORS.ink} />
              </PressableScale>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.title, { fontSize: s(26) }]} numberOfLines={1} adjustsFontSizeToFit>Join a class</Text>
                <Text style={[styles.subtitle, { fontSize: s(18), lineHeight: s(21) }]} numberOfLines={1}>ask your teacher for the code</Text>
              </View>
            </View>

            {/* Mateo */}
            <FadeIn distance={14} style={{ alignItems: 'center', marginTop: s(16) }}>
              <Image source={MATEO.openHand} resizeMode="contain" style={{ width: mateoH * (177 / 360), height: mateoH }} accessibilityIgnoresInvertColors />
            </FadeIn>

            {/* the board */}
            <FadeIn delay={120}>
              <Animated.View style={[styles.board, { borderWidth: s(7), padding: s(18), marginTop: -s(6) }, shakeStyle]}>
                <Text style={[styles.boardKicker, { fontSize: s(12) }]}>INVITE CODE</Text>
                <Text style={[styles.boardText, { fontSize: s(15), lineHeight: s(21), marginTop: s(4) }]}>
                  Type the code your teacher shared to join their class.
                </Text>

                <View style={[styles.slip, { marginTop: s(16), paddingHorizontal: s(10), paddingVertical: s(6) }, focused && styles.slipFocus, !!error && styles.slipError]}>
                  <TextInput
                    style={[styles.input, { fontSize: s(30), height: Math.max(56, s(60)), letterSpacing: s(6) }]}
                    value={code}
                    onChangeText={(t) => { setCode(t.toUpperCase()); if (error) setError(''); }}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    placeholder="ABC123"
                    placeholderTextColor="#CDB894"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={10}
                    editable={!isJoining}
                    onSubmitEditing={handleJoin}
                    returnKeyType="go"
                    accessibilityLabel="Invite code"
                  />
                </View>

                {error ? (
                  <View style={[styles.row, { gap: s(6), marginTop: s(10), justifyContent: 'center' }]} accessibilityLiveRegion="polite">
                    <Ionicons name="alert-circle" size={s(16)} color={COLORS.chalkPink} />
                    <Text style={[styles.error, { fontSize: s(14), lineHeight: s(19) }]}>{error}</Text>
                  </View>
                ) : null}

                <PressableScale
                  onPress={handleJoin}
                  disabled={isJoining}
                  containerStyle={{ alignSelf: 'stretch', marginTop: s(16) }}
                  style={[styles.btn, styles.btnRed, { minHeight: Math.max(50, s(52)) }, isJoining && { opacity: 0.75 }]}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isJoining, busy: isJoining }}
                >
                  {isJoining ? <ActivityIndicator color={COLORS.paper} /> : (
                    <>
                      <Ionicons name="enter-outline" size={s(19)} color={COLORS.paper} />
                      <Text style={[styles.btnText, { fontSize: s(16) }]}>Join class</Text>
                    </>
                  )}
                </PressableScale>
              </Animated.View>
            </FadeIn>

            <Pressable onPress={goBack} disabled={isJoining} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, marginTop: s(8) }} accessibilityRole="button">
              <Text style={[styles.cancel, { fontSize: s(15) }, isJoining && { opacity: 0.4 }]}>Cancel</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardSafe>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.woodDark },
  row: { flexDirection: 'row', alignItems: 'center' },
  backBtn: { backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', ...shadow(0.3, 4, 2, 4) },
  title: { fontFamily: FONT.display, color: COLORS.paper },
  subtitle: { fontFamily: FONT.chalk, color: COLORS.goldLight },

  board: { backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, borderRadius: 8, ...shadow(0.5, 14, 10, 10) },
  boardKicker: { fontFamily: FONT.heavy, letterSpacing: 1.6, color: COLORS.chalkMint, textAlign: 'center' },
  boardText: { fontFamily: FONT.body, color: '#E8E0CC', textAlign: 'center' },
  slip: { backgroundColor: COLORS.paper, borderRadius: 6, borderWidth: 3, borderColor: COLORS.paper, transform: [{ rotate: '-0.8deg' }] },
  slipFocus: { borderColor: COLORS.goldLight },
  slipError: { borderColor: COLORS.chalkPink },
  input: { fontFamily: FONT.display, color: COLORS.ink, textAlign: 'center', padding: 0 },
  error: { flexShrink: 1, fontFamily: FONT.bold, color: COLORS.chalkPink, textAlign: 'center' },

  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10 },
  btnRed: { backgroundColor: COLORS.red, borderBottomWidth: 4, borderBottomColor: COLORS.redShadow },
  btnText: { fontFamily: FONT.heavy, color: COLORS.paper, includeFontPadding: false },
  cancel: { fontFamily: FONT.heavy, color: COLORS.goldLight },
});