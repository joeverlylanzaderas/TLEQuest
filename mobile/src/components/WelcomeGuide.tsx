// mobile/src/components/WelcomeGuide.tsx
// Shown once, the first time someone reaches their home area after logging in.
//  - student: Mateo, the head waiter, welcomes them, then the guided tour (both can be skipped)
//  - teacher: the 4-card welcome pop-up (unchanged)
import React, { useEffect, useRef, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, StyleSheet, Animated, Easing, Image, Pressable, Platform, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { T, COLORS, FONT } from '../theme/theme';
import { hasSeenGuide, markGuideSeen } from '../utils/guideSeen';
import { WELCOME, GuideRole, TileColor } from './GuideContent';
import { MATEO } from './MateoPoses';
import { motionReduced } from './Motion';
import { markTourSeen } from '../utils/coachSeen';
import { getCachedProfile, peekSavedProfile } from '../utils/profileStore';
import { useClassScope, selectedClassName } from '../utils/selectedClass';
import { useCoach } from './CoachTour';
import { MAIN_TOUR_IDS } from './CoachContent';

const BROWN = T('#5C2C16');
const MUTED = T('#8A6A2A');
const GOLD = T('#F5B921');
const LINE = T('#EADEC9');

const TILE: Record<TileColor, { bg: string; icon: string }> = {
  gold: { bg: GOLD, icon: '#3A2B1A' },
  brown: { bg: BROWN, icon: '#FFFFFF' },
  blue: { bg: '#3E6FA3', icon: '#FFFFFF' },
  green: { bg: '#166B3A', icon: '#FFFFFF' },
};

export default function WelcomeGuide({ role }: { role: GuideRole }) {
  return role === 'student' ? <StudentGuide /> : <TeacherWelcome />;
}

// ------------------------------------------------------------------ student
// Mateo, the head waiter, welcomes the student (OnboardingV2 canvas), then walks them through the app.
function StudentGuide() {
  const { user } = useAuth();
  const coach = useCoach();
  const scope = useClassScope();
  const userId = user?.id;
  const [visible, setVisible] = useState(false);
  const [firstName, setFirstName] = useState('');
  const { width, height } = useWindowDimensions();
  const k = Math.max(0.85, Math.min(width / 390, 1.15));
  const z = (v: number) => Math.round(v * k);
  const mateoH = Math.round(Math.min(height * 0.34, z(270)));

  useEffect(() => {
    if (userId == null) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    hasSeenGuide(userId).then((seen) => {
      if (alive && !seen) {
        // Wait a moment: a screen opened while the page is still sliding in after login can be dropped on some Android phones.
        timer = setTimeout(() => { if (alive) setVisible(true); }, 700);
      }
    });
    const cached = getCachedProfile();
    if (cached?.profile?.first_name) setFirstName(cached.profile.first_name.trim());
    else peekSavedProfile().then((p) => { if (alive && p?.profile?.first_name) setFirstName(p.profile.first_name.trim()); }).catch(() => {});
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [userId]);

  // entrance: backdrop fades, Mateo rises, the card slides up a beat later (native driver)
  const enter = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) return;
    if (motionReduced()) { enter.setValue(1); return; }
    enter.setValue(0);
    Animated.timing(enter, { toValue: 1, duration: 620, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(bob, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(bob, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    const t = setTimeout(() => loop.start(), 700);
    return () => { clearTimeout(t); loop.stop(); };
  }, [visible, enter, bob]);

  function close(startTour: boolean) {
    const done = () => {
      setVisible(false);
      if (userId != null) {
        markGuideSeen(userId);
        // skipping the welcome also skips the tour (it can be replayed from Profile)
        if (!startTour) markTourSeen(userId, MAIN_TOUR_IDS.student);
      }
      if (startTour) setTimeout(() => coach?.start(MAIN_TOUR_IDS.student), 350);
    };
    if (motionReduced()) { done(); return; }
    Animated.timing(enter, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(done);
  }

  const className = scope.classes.length ? selectedClassName(scope) : '';
  const fade = enter.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1] });
  const mateoUp = enter.interpolate({ inputRange: [0, 1], outputRange: [40, 0] });
  const cardOp = enter.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 0, 1] });
  const cardUp = enter.interpolate({ inputRange: [0, 0.45, 1], outputRange: [30, 30, 0] });
  const bobY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={() => close(false)}>
      <Animated.View style={[sg.backdrop, { opacity: fade, padding: z(20) }]}>
        <View style={{ width: '100%', maxWidth: 420, alignItems: 'center' }}>
          <Animated.View style={{ transform: [{ translateY: mateoUp }, { translateY: bobY }] }}>
            <Image
              source={MATEO.welcome}
              resizeMode="contain"
              style={{ width: mateoH * (401 / 480), height: mateoH }}
              accessibilityLabel="Mateo, the head waiter, holding a tray"
            />
          </Animated.View>
          <Animated.View style={[sg.card, { marginTop: z(18), padding: z(18), paddingTop: z(20), opacity: cardOp, transform: [{ translateY: cardUp }] }]}>
            <Text style={[sg.kicker, { fontSize: z(12) }]}>WELCOME TO TLEQUEST</Text>
            <Text style={[sg.title, { fontSize: z(26), lineHeight: z(31) }]}>{firstName ? `Welcome, ${firstName}!` : 'Welcome!'}</Text>
            <Text style={[sg.body, { fontSize: z(15), lineHeight: z(22) }]}>
              I’m Mateo, the head waiter.{className ? ` You’ve joined ${className}.` : ''} Ready for your first shift? Let me show you around.
            </Text>
            <View style={[sg.row, { marginTop: z(18), gap: z(10) }]}>
              <Pressable
                onPress={() => close(false)}
                style={({ pressed }) => [sg.btn, sg.btnOutline, { minHeight: Math.max(48, z(50)) }, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
              >
                <Text style={[sg.btnText, { fontSize: z(15), color: COLORS.ink }]} numberOfLines={1} adjustsFontSizeToFit>Skip tour</Text>
              </Pressable>
              <Pressable
                onPress={() => close(true)}
                style={({ pressed }) => [sg.btn, sg.btnRed, { flex: 1.6, minHeight: Math.max(48, z(50)) }, pressed && { transform: [{ scale: 0.97 }] }]}
                accessibilityRole="button"
              >
                <Text style={[sg.btnText, { fontSize: z(15), color: COLORS.paper }]} numberOfLines={1} adjustsFontSizeToFit>Show me around</Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const sg = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20,12,8,0.8)', alignItems: 'center', justifyContent: 'center' },
  card: {
    alignSelf: 'stretch', backgroundColor: COLORS.paper, borderRadius: 16,
    ...(Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } },
      default: { elevation: 14 },
    }) as object),
  },
  kicker: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.redLabel, textAlign: 'center' },
  title: { fontFamily: FONT.display, color: COLORS.ink, textAlign: 'center', marginTop: 4 },
  body: { fontFamily: FONT.body, color: COLORS.body, textAlign: 'center', marginTop: 8 },
  row: { flexDirection: 'row' },
  btn: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnOutline: { borderWidth: 2, borderColor: COLORS.dash },
  btnRed: { backgroundColor: COLORS.red, borderBottomWidth: 4, borderBottomColor: COLORS.redShadow },
  btnText: { fontFamily: FONT.heavy, includeFontPadding: false },
});

// ------------------------------------------------------------------ teacher (as before)
function TeacherWelcome() {
  const { user } = useAuth();
  const coach = useCoach();
  const userId = user?.id;
  const slides = WELCOME.teacher;
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (userId == null) return;
    let alive = true;
    hasSeenGuide(userId).then((seen) => {
      if (alive && !seen) {
        setIndex(0);
        setVisible(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  function finish() {
    setVisible(false);
    if (userId != null) markGuideSeen(userId);
    // right after the welcome cards, walk the teacher through the app (it can be skipped)
    setTimeout(() => coach?.start(MAIN_TOUR_IDS.teacher), 500);
  }

  const slide = slides[index];
  const isLast = index === slides.length - 1;
  const tile = TILE[slide.color];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={finish}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.topRow}>
            <Text style={styles.counter}>{index + 1} OF {slides.length}</Text>
            <TouchableOpacity
              onPress={finish}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Skip the guide"
            >
              <Text style={styles.skip}>Skip</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.tile, { backgroundColor: tile.bg }]}>
            <Ionicons name={slide.icon} size={64} color={tile.icon} />
          </View>

          <View style={styles.textBox}>
            <Text style={styles.title}>{slide.title}</Text>
            <Text style={styles.body}>{slide.body}</Text>
          </View>

          <View style={styles.dots}>
            {slides.map((_, i) => (
              <View key={i} style={[styles.dot, i === index && styles.dotOn]} />
            ))}
          </View>

          <TouchableOpacity
            style={[styles.button, isLast && styles.buttonLast]}
            onPress={() => (isLast ? finish() : setIndex((i) => i + 1))}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text style={[styles.buttonText, isLast && styles.buttonTextLast]}>
              {isLast ? "Let's start" : 'Next'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(40,22,12,0.62)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 380, backgroundColor: '#FFFFFF', borderRadius: 28, padding: 24, alignItems: 'center' },
  topRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  counter: { fontSize: 12, fontWeight: '800', letterSpacing: 1, color: MUTED },
  skip: { fontSize: 14, fontWeight: '800', color: BROWN },
  tile: { width: 132, height: 132, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  textBox: { minHeight: 116, alignItems: 'center', marginTop: 18 },
  title: { fontSize: 24, fontWeight: '900', color: BROWN, textAlign: 'center', marginBottom: 8 },
  body: { fontSize: 15, lineHeight: 22, color: MUTED, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center', marginVertical: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: LINE },
  dotOn: { width: 24, backgroundColor: BROWN },
  button: { width: '100%', height: 52, borderRadius: 14, backgroundColor: BROWN, alignItems: 'center', justifyContent: 'center' },
  buttonLast: { backgroundColor: GOLD },
  buttonText: { fontSize: 16, fontWeight: '800', color: '#FFFFFF' },
  buttonTextLast: { color: '#3A2B1A' },
});
