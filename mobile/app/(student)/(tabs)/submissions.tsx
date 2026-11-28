// mobile/app/(student)/(tabs)/submissions.tsx
import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, RefreshControl, StyleSheet, Image, Modal,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '../../../src/theme/theme';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { refreshClasses, inSelectedClass, useClassScope } from '../../../src/utils/selectedClass';
import AppHeader from '../../../src/components/AppHeader';
import { FadeIn, PressableScale } from '../../../src/components/Motion';
import { useAuth } from '../../../src/context/AuthContext';
import { getSubmissions } from '../../../src/api/submissions';
import { Submission } from '../../../src/types/submissions';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import BlockLoader from '../../../src/components/BlockLoader';

const GOLD = T('#F5B921');
const CREAM = T('#F5EDD8');
const BROWN = T('#5C2C16');
const MUTED = T('#8A6A2A');
const ORANGE = T('#EA580C');
const GREEN = '#22C55E';
const DARK_GREEN = '#15803D';

type Filter = 'all' | 'reviewed' | 'waiting';
const FILTERS: { key: Filter; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'all', label: 'All', icon: 'albums-outline' },
  { key: 'reviewed', label: 'Reviewed', icon: 'checkmark-done-outline' },
  { key: 'waiting', label: 'Waiting', icon: 'hourglass-outline' },
];

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function prettyResult(r: string): string {
  return r.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function Stars({ rating }: { rating: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons key={n} name={n <= rating ? 'star' : 'star-outline'} size={16} color={GOLD} />
      ))}
    </View>
  );
}

export default function StudentSubmissions() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const scope = useClassScope();
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [zoomUri, setZoomUri] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [, s] = await Promise.all([
        refreshClasses(user!.id),
        getSubmissions(),
      ]);
      setSubmissions(s);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not load your submissions.');
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      load().finally(() => setIsLoading(false));
    }, [load])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  const classSubmissions = useMemo(
    () => submissions.filter((s) => inSelectedClass(scope, s.group)),
    [submissions, scope],
  );
  const visible = classSubmissions.filter((s) =>
    filter === 'all' ? true : filter === 'reviewed' ? s.is_reviewed : !s.is_reviewed,
  );

  return (
    <View style={styles.screen}>
      {/* Same header as Home */}
      <AppHeader role="student" />

      {isLoading ? (
        <View style={styles.centered}>
          <BlockLoader />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: NAV_CLEARANCE + Math.min(insets.bottom, 8) }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={BROWN} />}
        >
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <View style={styles.titleRow}>
            <View style={styles.titleIcon}>
              <Ionicons name="camera" size={20} color="#fff" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.pageTitle} numberOfLines={1} maxFontSizeMultiplier={1.2}>Submissions</Text>
              <Text style={styles.pageSub} numberOfLines={1} maxFontSizeMultiplier={1.2}>Your group's finished work</Text>
            </View>
          </View>

          {classSubmissions.length > 0 && (
            <FadeIn>
              <View style={styles.filterRow}>
                {FILTERS.map((f) => {
                  const on = filter === f.key;
                  return (
                    <TouchableOpacity
                      key={f.key}
                      onPress={() => setFilter(f.key)}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={[styles.chip, on && styles.chipOn]}
                    >
                      <Ionicons name={f.icon} size={14} color={on ? '#fff' : BROWN} />
                      <Text style={[styles.chipText, on && { color: '#fff' }]} maxFontSizeMultiplier={1.15}>{f.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </FadeIn>
          )}

          {classSubmissions.length === 0 ? (
            <FadeIn>
              <View style={styles.emptyCard}>
                <View style={styles.emptyIcon}>
                  <Ionicons name="camera-outline" size={34} color={ORANGE} />
                </View>
                <Text style={styles.emptyTitle}>No submissions yet</Text>
                <Text style={styles.emptyText}>
                  When your group leader submits your final output, it will show up here with your teacher's feedback.
                </Text>
              </View>
            </FadeIn>
          ) : visible.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="search-outline" size={28} color="#B8A671" />
              <Text style={styles.emptyTitle}>Nothing here</Text>
              <Text style={styles.emptyText}>No {filter === 'reviewed' ? 'reviewed' : 'waiting'} submissions right now.</Text>
            </View>
          ) : (
            visible.map((s, idx) => {
              const accepted = s.classifier_result === 'ACCEPTED';
              return (
                <FadeIn key={s.id} delay={Math.min(idx, 6) * 80}>
                  <View style={styles.card}>
                    <PressableScale onPress={() => setZoomUri(s.image_url)} scaleTo={0.985} accessibilityLabel="View photo larger">
                      <View style={styles.photoWrap}>
                        <Image source={{ uri: s.image_url }} style={styles.photo} />
                        <View style={styles.photoBadges}>
                          <View style={[styles.photoBadge, { backgroundColor: accepted ? GREEN : ORANGE }]}>
                            <Ionicons name={accepted ? 'checkmark-circle' : 'alert-circle'} size={13} color="#fff" />
                            <Text style={styles.photoBadgeText} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                              {accepted ? 'AI approved' : `AI: ${prettyResult(s.classifier_result)}`}
                            </Text>
                          </View>
                          <View style={[styles.photoBadge, { backgroundColor: s.is_reviewed ? '#3B82F6' : 'rgba(58,43,26,0.78)' }]}>
                            <Ionicons name={s.is_reviewed ? 'ribbon' : 'hourglass'} size={12} color="#fff" />
                            <Text style={styles.photoBadgeText} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                              {s.is_reviewed ? 'Reviewed' : 'Waiting for teacher'}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.expand}>
                          <Ionicons name="expand" size={14} color="#fff" />
                        </View>
                      </View>
                    </PressableScale>

                    <View style={styles.cardBody}>
                      <Text style={styles.questTitle} numberOfLines={2} maxFontSizeMultiplier={1.2}>{s.quest_title}</Text>

                      <View style={styles.metaRow}>
                        <View style={styles.metaItem}>
                          <Ionicons name="people" size={12} color={MUTED} />
                          <Text style={styles.meta} numberOfLines={1}>{s.group_name}</Text>
                        </View>
                        <View style={styles.metaItem}>
                          <Ionicons name="person" size={12} color={MUTED} />
                          <Text style={styles.meta} numberOfLines={1}>{s.student_name || s.student_username}</Text>
                        </View>
                        <View style={styles.metaItem}>
                          <Ionicons name="time" size={12} color={MUTED} />
                          <Text style={styles.meta} numberOfLines={1}>{formatDateTime(s.submitted_at)}</Text>
                        </View>
                      </View>

                      {s.generated_feedback ? (
                        <View style={styles.aiBox}>
                          <View style={styles.noteHead}>
                            <Ionicons name="sparkles" size={13} color={accepted ? DARK_GREEN : ORANGE} />
                            <Text style={[styles.noteLabel, { color: accepted ? DARK_GREEN : ORANGE }]}>AI FEEDBACK</Text>
                          </View>
                          <Text style={styles.aiFeedback}>{s.generated_feedback}</Text>
                        </View>
                      ) : null}

                      {s.is_reviewed && (
                        <View style={styles.teacherBox}>
                          <View style={styles.teacherTop}>
                            <View style={[styles.noteHead, { flexShrink: 1 }]}>
                              <Ionicons name="school" size={14} color={MUTED} />
                              <Text style={styles.noteLabel} numberOfLines={1}>TEACHER FEEDBACK</Text>
                            </View>
                            {s.teacher_rating ? <Stars rating={s.teacher_rating} /> : null}
                          </View>
                          <Text style={styles.teacherText}>
                            {s.teacher_feedback || 'Your teacher reviewed this without a written comment.'}
                          </Text>
                          {s.reviewed_by_username ? (
                            <Text style={styles.reviewedBy}>by {s.reviewed_by_name || s.reviewed_by_username}</Text>
                          ) : null}
                        </View>
                      )}
                    </View>
                  </View>
                </FadeIn>
              );
            })
          )}
        </ScrollView>
      )}

      <Modal visible={zoomUri !== null} transparent animationType="fade" onRequestClose={() => setZoomUri(null)}>
        <TouchableOpacity style={styles.zoomOverlay} activeOpacity={1} onPress={() => setZoomUri(null)}>
          {zoomUri && <Image source={{ uri: zoomUri }} style={styles.zoomImage} resizeMode="contain" />}
          <View style={[styles.zoomClose, { top: insets.top + 12 }]}>
            <Ionicons name="close" size={22} color="#fff" />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CREAM },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { padding: 16, paddingTop: 18, width: '100%', maxWidth: 620, alignSelf: 'center' },
  errorText: { color: '#B3261E', marginBottom: 12, fontSize: 13 },

  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  titleIcon: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center',
    borderBottomWidth: 3, borderBottomColor: 'rgba(0,0,0,0.2)',
  },
  pageTitle: { fontSize: 26, fontWeight: '900', color: BROWN },
  pageSub: { fontSize: 12, fontWeight: '700', color: MUTED, marginTop: 1 },

  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 14, height: 36,
    borderWidth: 2, borderColor: 'rgba(92,44,22,0.12)',
  },
  chipOn: { backgroundColor: BROWN, borderColor: BROWN },
  chipText: { fontSize: 13, fontWeight: '800', color: BROWN },

  emptyCard: {
    backgroundColor: '#fff', borderRadius: 22, padding: 26, alignItems: 'center', gap: 8, marginTop: 8,
    borderWidth: 2, borderColor: 'rgba(92,44,22,0.08)', borderBottomWidth: 4,
  },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFF1DC', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: BROWN },
  emptyText: { color: MUTED, fontSize: 13, textAlign: 'center', lineHeight: 19 },

  card: {
    backgroundColor: '#fff', borderRadius: 22, overflow: 'hidden', marginBottom: 16,
    borderWidth: 2, borderColor: 'rgba(92,44,22,0.1)', borderBottomWidth: 5,
    shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.12, shadowRadius: 10, elevation: 4,
  },
  photoWrap: { width: '100%', aspectRatio: 4 / 3, backgroundColor: T('#EADEC9') },
  photo: { width: '100%', height: '100%' },
  photoBadges: { position: 'absolute', top: 10, left: 10, right: 44, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  photoBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, maxWidth: '100%' },
  photoBadgeText: { color: '#fff', fontSize: 11, fontWeight: '900', flexShrink: 1 },
  expand: {
    position: 'absolute', top: 10, right: 10, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(58,43,26,0.7)',
    alignItems: 'center', justifyContent: 'center',
  },

  cardBody: { padding: 14 },
  questTitle: { fontSize: 17, fontWeight: '900', color: T('#7c2d12') },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, marginTop: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', flexShrink: 1 },
  meta: { fontSize: 11, fontWeight: '700', color: MUTED, flexShrink: 1 },

  aiBox: { backgroundColor: '#F7F3EA', borderRadius: 14, padding: 12, marginTop: 12 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 5 },
  noteLabel: { fontSize: 10, fontWeight: '900', color: MUTED, letterSpacing: 0.8, flexShrink: 1 },
  aiFeedback: { fontSize: 13, color: '#5A5A5A', lineHeight: 19 },

  teacherBox: {
    backgroundColor: '#FFF7D6', borderRadius: 14, padding: 12, marginTop: 10, borderLeftWidth: 4, borderLeftColor: GOLD,
  },
  teacherTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 },
  teacherText: { fontSize: 14, color: BROWN, lineHeight: 20 },
  reviewedBy: { fontSize: 11, color: MUTED, marginTop: 6, fontStyle: 'italic' },

  zoomOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  zoomImage: { width: '100%', height: '80%' },
  zoomClose: {
    position: 'absolute', right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
});