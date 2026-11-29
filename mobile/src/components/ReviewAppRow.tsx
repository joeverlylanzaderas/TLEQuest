// mobile/src/components/ReviewAppRow.tsx
// Two small pieces for the testing phase review (see ReviewApp.tsx):
//   <ReviewAppRow role="student" />                 a row for Profile / Settings that opens the review
//   const { signOutAfterReviewPrompt, reviewPrompt } = useReviewBeforeSignOut(role)
//       call signOutAfterReviewPrompt() instead of signOut(), and render {reviewPrompt} on the screen.
//       If the user has not sent a review yet they are asked once, and can skip with "Do it later".
import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Svg, { Rect, Path, Circle, Ellipse } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { T } from '../theme/theme';
import { useAuth } from '../context/AuthContext';
import { getMyReview } from '../api/feedback';
import ConfirmModal from './ConfirmModal';

const GOLD = T('#F5B921');
const BROWN = T('#5C2C16');
const MUTED = T('#8A6A2A');
const ORANGE = T('#EA580C');
const GREEN = '#85A95E';
const LILAC = '#9D7CE8';

type Role = 'student' | 'teacher';
const routeFor = (role: Role) => (role === 'teacher' ? '/(teacher)/review' : '/(student)/review');

/** Playful note-taking character emblem inspired by the warm yellow & orange art style. */
function NoteBuddyBadge({ size = 44 }: { size?: number }) {
  return (
    <View style={[styles.buddyWrap, { width: size, height: size, borderRadius: Math.round(size * 0.34) }]}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Rect x="10" y="9" width="36" height="38" rx="14" fill="#FCD34D" stroke="#3A2314" strokeWidth="3.2" />
        <Ellipse cx="28" cy="14" rx="11" ry="4" fill="#FDE68A" stroke="#3A2314" strokeWidth="2.4" />
        <Circle cx="25" cy="26" r="2.6" fill="#3A2314" />
        <Circle cx="35" cy="26" r="2.6" fill="#3A2314" />
        <Circle cx="30" cy="30" r="3.4" fill={ORANGE} />
        <Path d="M26 35 Q30 38 34 35" stroke="#3A2314" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        <Path d="M13 24 L8 35 L14 37" stroke="#3A2314" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Path d="M11 38 L17 20" stroke="#3A2314" strokeWidth="3" strokeLinecap="round" />
        <Rect x="24" y="37" width="30" height="19" rx="7" fill={ORANGE} stroke="#3A2314" strokeWidth="3" />
        <Path d="M30 46 Q35 43 39 46 T48 46" stroke="#FFF7E0" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  );
}

export function ReviewAppRow({ role }: { role: Role }) {
  const router = useRouter();
  const [sent, setSent] = useState<boolean | null>(null);

  // check again whenever the screen is shown, so the badge changes after the review is sent
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      getMyReview().then((r) => alive && setSent(r.submitted)).catch(() => {});
      return () => { alive = false; };
    }, [])
  );

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={() => router.push(routeFor(role) as any)}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel="Review the app"
    >
      <NoteBuddyBadge size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.titleLine}>
          <Text style={styles.rowText} numberOfLines={1}>Review the app</Text>
          <View style={styles.moodDots} pointerEvents="none">
            <View style={[styles.moodDot, { backgroundColor: LILAC }]} />
            <View style={[styles.moodDot, { backgroundColor: ORANGE }]} />
            <View style={[styles.moodDot, { backgroundColor: GOLD }]} />
            <View style={[styles.moodDot, { backgroundColor: GREEN }]} />
          </View>
        </View>
        <Text style={styles.rowSub} numberOfLines={2}>Rate TLEQuest and answer the questionnaire</Text>
      </View>
      {sent === true ? (
        <View style={[styles.badge, { backgroundColor: '#DCF2E3' }]}>
          <Ionicons name="checkmark" size={12} color="#166B3A" />
          <Text style={[styles.badgeText, { color: '#166B3A' }]}>Sent</Text>
        </View>
      ) : sent === false ? (
        <View style={[styles.badge, { backgroundColor: ORANGE }]}>
          <Text style={[styles.badgeText, { color: '#fff' }]}>To do</Text>
        </View>
      ) : null}
      <View style={styles.chevCircle}>
        <Ionicons name="chevron-forward" size={15} color={BROWN} />
      </View>
    </TouchableOpacity>
  );
}

export function useReviewBeforeSignOut(role: Role) {
  const { signOut } = useAuth();
  const router = useRouter();
  const [asking, setAsking] = useState(false);

  const signOutAfterReviewPrompt = useCallback(async () => {
    try {
      const mine = await getMyReview();
      if (!mine.submitted) { setAsking(true); return; }
    } catch {
      // no connection or the server is busy: never block signing out
    }
    signOut();
  }, [signOut]);

  const reviewPrompt = (
    <ConfirmModal
      visible={asking}
      icon="star-outline"
      title={<Text style={styles.promptTitle}>Review TLEQuest before you go?</Text>}
      message="Rate the app and answer a short questionnaire. It takes about 5 to 8 minutes and helps us improve TLEQuest."
      confirmText="Review now"
      cancelText="Do it later"
      onConfirm={() => { setAsking(false); router.push(routeFor(role) as any); }}
      onCancel={() => { setAsking(false); signOut(); }}
    />
  );

  return { signOutAfterReviewPrompt, reviewPrompt };
}

const styles = StyleSheet.create({
  row: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFDF7',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(92, 44, 22, 0.12)',
    borderBottomWidth: 4,
    borderBottomColor: 'rgba(92, 44, 22, 0.18)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  buddyWrap: {
    backgroundColor: '#FFF3D1',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 185, 33, 0.55)',
    overflow: 'hidden',
  },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowText: { fontSize: 14, fontWeight: '900', color: BROWN, flexShrink: 1 },
  moodDots: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  moodDot: { width: 7, height: 7, borderRadius: 4 },
  rowSub: { fontSize: 11, fontWeight: '600', color: MUTED, marginTop: 2, lineHeight: 15 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  chevCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#F7EBD0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptTitle: { textAlign: 'center', alignSelf: 'stretch', fontWeight: '900', color: BROWN },
});