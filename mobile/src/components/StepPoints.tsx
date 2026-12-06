// mobile/src/components/StepPoints.tsx
// Small chip with what a quest step is worth (Step checklist + Quest Overview step cards).
//   "5 pts"                 gold     the step isn't done yet
//   "+5 pts · after review" cream    done, but the points come after the teacher reviews the final photo
//   "+5 pts"                green    the points are in
//
// Each step shows the points the TEACHER set for that step in the quest builder.
// Non-final steps give their points as soon as the checklist is done; the final step's points (and any badge)
// come after the teacher reviews the final photo, so a done final step says "after review" until then.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ProgressStep } from '../types/assignments';
import { COLORS, FONT } from '../theme/theme';

export type StepPointsState = 'upcoming' | 'pending' | 'earned';
export interface StepPointsInfo { pts: number; state: StepPointsState; badge: boolean }

/** Points to show for every step of a quest, keyed by step id (exactly what the teacher set per step). */
export function stepPointsFor(steps: ProgressStep[]): Record<number, StepPointsInfo> {
  const out: Record<number, StepPointsInfo> = {};
  for (const st of steps) {
    const set = st.points ?? 0;
    const got = st.points_earned ?? 0;
    const done = st.status === 'completed';
    out[st.id] = {
      pts: got > 0 ? got : set,
      state: got > 0 ? 'earned' : !done ? 'upcoming' : st.points_held ? 'pending' : 'earned',
      badge: !!st.has_badge,
    };
  }
  return out;
}

export default function StepPoints({ info, size }: { info?: StepPointsInfo; size: number }) {
  if (!info || (info.pts <= 0 && !info.badge)) return null;
  const { pts, state, badge } = info;
  const bg = state === 'earned' ? COLORS.green : state === 'pending' ? COLORS.paperInset : COLORS.goldLight;
  const fg = state === 'earned' ? COLORS.paper : state === 'pending' ? COLORS.greenText : COLORS.ink;
  const label = pts > 0
    ? state === 'upcoming' ? `${pts} pts` : state === 'pending' ? `+${pts} pts · after review` : `+${pts} pts`
    : 'Badge';
  const icon = state === 'earned' ? 'checkmark-circle' : state === 'pending' ? 'hourglass-outline' : 'star';
  return (
    <View
      style={[styles.chip, { backgroundColor: bg, paddingHorizontal: Math.round(size * 0.7), minHeight: Math.round(size * 1.9) }]}
      accessible
      accessibilityLabel={
        state === 'earned' ? `Earned ${pts} points`
        : state === 'pending' ? `${pts} points, added after your teacher reviews the final photo`
        : `Worth ${pts} points`
      }
    >
      <Ionicons name={icon} size={Math.round(size * 1.1)} color={fg} />
      <Text style={[styles.text, { fontSize: size, color: fg }]} numberOfLines={1}>{label}</Text>
      {badge && pts > 0 ? <Ionicons name="ribbon" size={Math.round(size * 1.1)} color={fg} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, alignSelf: 'flex-start' },
  text: { fontFamily: FONT.heavy, includeFontPadding: false },
});
