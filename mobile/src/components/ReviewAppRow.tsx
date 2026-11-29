// mobile/src/components/ReviewAppRow.tsx
// Two small pieces for the testing phase review (see ReviewApp.tsx):
//   <ReviewAppRow role="student" />                 a row for Profile / Settings that opens the review
//   const { signOutAfterReviewPrompt, reviewPrompt } = useReviewBeforeSignOut(role)
//       call signOutAfterReviewPrompt() instead of signOut(), and render {reviewPrompt} on the screen.
//       If the user has not sent a review yet they are asked once, and can skip with "Do it later".
import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { T } from '../theme/theme';
import { useAuth } from '../context/AuthContext';
import { getMyReview } from '../api/feedback';
import ConfirmModal from './ConfirmModal';

const BROWN = T('#5C2C16');
const MUTED = T('#8A6A2A');
const ORANGE = T('#EA580C');

type Role = 'student' | 'teacher';
const routeFor = (role: Role) => (role === 'teacher' ? '/(teacher)/review' : '/(student)/review');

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
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel="Review the app"
    >
      <Ionicons name="star-outline" size={20} color={BROWN} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowText}>Review the app</Text>
        <Text style={styles.rowSub}>Rate TLEQuest and answer the questionnaire</Text>
      </View>
      {sent === true ? (
        <View style={[styles.badge, { backgroundColor: '#DCF2E3' }]}><Text style={[styles.badgeText, { color: '#166B3A' }]}>Sent</Text></View>
      ) : sent === false ? (
        <View style={[styles.badge, { backgroundColor: ORANGE }]}><Text style={[styles.badgeText, { color: '#fff' }]}>To do</Text></View>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={MUTED} />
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
      title="Review TLEQuest before you go?"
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
  row: { marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 14 },
  rowText: { fontSize: 14, fontWeight: '800', color: BROWN },
  rowSub: { fontSize: 11, color: MUTED, marginTop: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
});
