// mobile/src/components/ReviewStatusNote.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { T } from '../theme/theme';
import { Ionicons } from '@expo/vector-icons';

export type ReviewStatus = 'none' | 'waiting' | 'reviewed' | 'resubmit';

// Shown once the group's final output was submitted:
//  waiting  -> "Waiting for teacher review"
//  reviewed -> final points + badge were released
//  resubmit -> the teacher asked the group to submit again
export default function ReviewStatusNote({ status }: { status?: ReviewStatus }) {
  if (status !== 'waiting' && status !== 'reviewed' && status !== 'resubmit') return null;
  if (status === 'resubmit') {
    return (
      <View style={[styles.box, styles.resubmit]}>
        <Ionicons name="refresh-circle" size={18} color={T('#EA580C')} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: T('#EA580C') }]}>Your teacher asked for a resubmission</Text>
          <Text style={styles.sub}>Read the feedback, fix your table setup and submit a new photo.</Text>
        </View>
      </View>
    );
  }
  const waiting = status === 'waiting';
  return (
    <View style={[styles.box, waiting ? styles.waiting : styles.reviewed]}>
      <Ionicons
        name={waiting ? 'time' : 'checkmark-circle'}
        size={18}
        color={waiting ? T('#EA580C') : '#22C55E'}
      />
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: waiting ? T('#EA580C') : '#15803D' }]}>
          {waiting ? 'Waiting for teacher review' : 'Reviewed by your teacher'}
        </Text>
        <Text style={styles.sub}>
          {waiting
            ? 'Your final points and badge will be added once your teacher sends feedback.'
            : 'Your final points and badge have been added.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 12, marginTop: 16, borderWidth: 1 },
  waiting: { backgroundColor: '#FFF7D6', borderColor: '#F3D98B' },
  reviewed: { backgroundColor: '#ECFDF3', borderColor: '#A7E3BD' },
  resubmit: { backgroundColor: '#FFF1E6', borderColor: '#F5B88A' },
  title: { fontSize: 13, fontWeight: '800' },
  sub: { fontSize: 11, color: '#666', marginTop: 2, lineHeight: 16 },
});
