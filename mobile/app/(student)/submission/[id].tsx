// mobile/app/(student)/submission/[id].tsx
// One submission in the café style (SubmissionDetail canvas):
//   - back button, "SUBMISSION" + quest title
//   - the photo as a big polaroid with AI / review stamps, tap (or the corner button) for full screen
//   - details ticket: group, sent by, quest; Kitchen AI check; the teacher's feedback on lined paper (or "waiting")
//   - "Redo this quest" when the teacher asked for a new photo (newest submission only)
// Opens instantly from the list's data, then refreshes from the server.
import React, { useCallback, useState } from 'react';
import {
  View, Text, Image, ScrollView, Modal, Pressable, RefreshControl, StyleSheet, useWindowDimensions, Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getSubmission, getSubmissions } from '../../../src/api/submissions';
import { getMyProgress } from '../../../src/api/assignments';
import { Submission } from '../../../src/types/submissions';
import { FadeIn, PressableScale } from '../../../src/components/Motion';
import CafeLoader, { CAFE_BG } from '../../../src/components/CafeLoader';
import { cachedSubmission, rememberSubmission, rememberSubmissions, isLatestFor, formatWhen } from '../../../src/utils/submissionCache';
import { COLORS, FONT } from '../../../src/theme/theme';

const MAX_CONTENT_W = 560;

function feedbackFor(label: string) {
  return label === 'ACCEPTED'
    ? 'Our AI found your table setup complete. Your teacher reviews it too.'
    : 'Our AI flagged this photo for a closer look. Your teacher will check it and send feedback.';
}

export default function SubmissionDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.22));
  const s = (v: number) => Math.round(v * k);
  const pad = s(16);

  const { id } = useLocalSearchParams<{ id: string }>();
  const subId = Number(id);
  const [sub, setSub] = useState<Submission | null>(() => cachedSubmission(subId));
  const [latest, setLatest] = useState(true);
  const [progressId, setProgressId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(!cachedSubmission(subId));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [fresh, all, progress] = await Promise.all([
        getSubmission(subId),
        getSubmissions().catch(() => null),
        getMyProgress().catch(() => null),
      ]);
      rememberSubmission(fresh);
      if (all) rememberSubmissions(all);
      setSub(fresh);
      setLatest(isLatestFor(fresh, all ?? undefined));
      const p = progress?.find((x) => x.quest_assignment === fresh.quest_assignment);
      setProgressId(p ? p.id : null);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not load this submission.');
    }
  }, [subId]);

  useFocusEffect(
    useCallback(() => {
      load().finally(() => setIsLoading(false));
    }, [load]),
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/(student)/(tabs)/submissions' as any));

  const background = (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image source={CAFE_BG} resizeMode="cover" style={{ width: winW, height: winH }} fadeDuration={0} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(36,22,14,0.7)' }]} />
    </View>
  );

  if (isLoading && !sub) return <CafeLoader />;

  const accepted = sub?.classifier_result === 'ACCEPTED';
  const aiChecked = !!sub?.classifier_result && (sub?.confidence_score ?? 0) > 0;
  const redo = !!sub && sub.is_reviewed && sub.resubmission_requested && latest;
  const stars = sub?.teacher_rating ?? 0;
  const reviewer = sub?.reviewed_by_name || sub?.reviewed_by_username || '';

  return (
    <View style={styles.screen}>
      {background}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ alignItems: 'center', paddingTop: insets.top + s(8), paddingBottom: insets.bottom + s(32) }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} />}
      >
        <View style={{ width: contentW, paddingHorizontal: pad }}>
          {/* header */}
          <View style={[styles.row, { gap: s(12) }]}>
            <PressableScale
              onPress={goBack}
              scaleTo={0.9}
              style={[styles.backBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)), borderRadius: Math.max(22, s(22)) }]}
              accessibilityRole="button"
              accessibilityLabel="Back to submissions"
            >
              <Ionicons name="chevron-back" size={s(22)} color={COLORS.ink} />
            </PressableScale>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.kicker, { fontSize: s(11), color: COLORS.goldLight }]}>SUBMISSION</Text>
              <Text style={[styles.title, { fontSize: s(22), lineHeight: s(26) }]} numberOfLines={2}>{sub?.quest_title ?? ''}</Text>
            </View>
          </View>

          {error ? (
            <View style={[styles.errorBox, { marginTop: s(16) }]}><Text style={[styles.errorText, { fontSize: s(13) }]}>{error}</Text></View>
          ) : null}

          {sub ? (
            <>
              {/* photo */}
              <FadeIn distance={12}>
                <View style={[styles.photoFrame, { marginTop: s(20), marginHorizontal: s(4), padding: s(10), paddingBottom: s(8) }]}>
                  <Pressable onPress={() => setZoom(true)} accessibilityRole="imagebutton" accessibilityLabel="View full photo">
                    <Image source={{ uri: sub.image_url }} style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: COLORS.paperInset }} />
                    <View style={[styles.stamps, { left: s(8), top: s(8) }]}>
                      {aiChecked ? (
                        <View style={[styles.stamp, { borderColor: accepted ? COLORS.greenText : COLORS.flagged, transform: [{ rotate: '-4deg' }] }]}>
                          <Text style={[styles.stampText, { fontSize: s(11), color: accepted ? COLORS.greenText : COLORS.flagged }]}>{accepted ? 'AI APPROVED' : 'AI: FOR REVIEW'}</Text>
                        </View>
                      ) : null}
                      <View style={[styles.stamp, { borderColor: sub.is_reviewed ? COLORS.blue : COLORS.goldDark, transform: [{ rotate: '3deg' }] }]}>
                        <Text style={[styles.stampText, { fontSize: s(11), color: sub.is_reviewed ? COLORS.blue : COLORS.goldDark }]}>{sub.is_reviewed ? 'REVIEWED' : 'WAITING'}</Text>
                      </View>
                    </View>
                    <View style={[styles.expand, { right: s(6), top: s(6) }]}>
                      <Ionicons name="expand-outline" size={s(18)} color={COLORS.paper} />
                    </View>
                  </Pressable>
                  <Text style={[styles.caption, { fontSize: s(20), lineHeight: s(24), marginTop: s(6) }]}>{formatWhen(sub.submitted_at)}</Text>
                </View>
              </FadeIn>

              {/* details */}
              <FadeIn delay={90}>
                <View style={[styles.ticket, { marginTop: s(22), padding: s(14) }]}>
                  {[
                    ['GROUP', sub.group_name],
                    ['SENT BY', sub.student_name || sub.student_username],
                    ['QUEST', sub.quest_title],
                  ].map(([label, value]) => (
                    <View key={label} style={[styles.row, { alignItems: 'flex-start', gap: s(12), marginBottom: s(6) }]}>
                      <Text style={[styles.dt, { fontSize: s(11), width: s(68), marginTop: 2 }]}>{label}</Text>
                      <Text style={[styles.dd, { fontSize: s(14), lineHeight: s(19) }]}>{value}</Text>
                    </View>
                  ))}

                  {/* Kitchen AI */}
                  <View
                    style={[
                      styles.aiBox,
                      { marginTop: s(10), padding: s(12) },
                      accepted ? { borderColor: '#8CC4A3', backgroundColor: '#EAF4EC' } : { borderColor: '#E0A866', backgroundColor: '#FBEEDC' },
                    ]}
                  >
                    <View style={[styles.row, { gap: 6 }]}>
                      <Ionicons name="sparkles" size={s(15)} color={accepted ? COLORS.greenText : COLORS.flagged} />
                      <Text style={[styles.kicker, { fontSize: s(12), color: accepted ? COLORS.greenText : COLORS.flagged }]}>KITCHEN AI CHECK</Text>
                    </View>
                    <Text style={[styles.body, { fontSize: s(14), lineHeight: s(20), marginTop: s(4) }]}>
                      {aiChecked ? (sub.generated_feedback || feedbackFor(sub.classifier_result)) : 'The AI check wasn’t available, so your teacher reviews your photo directly.'}
                    </Text>
                  </View>

                  {/* teacher */}
                  {sub.is_reviewed ? (
                    <View style={[styles.note, { marginTop: s(14), padding: s(12), paddingLeft: s(16) }]}>
                      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        {Array.from({ length: 14 }).map((_, i) => <View key={i} style={[styles.noteLine, { top: s(26) * (i + 1) }]} />)}
                      </View>
                      <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
                        <View style={[styles.row, { gap: 6, flexShrink: 1 }]}>
                          <Ionicons name="school-outline" size={s(16)} color={COLORS.blue} />
                          <Text style={[styles.kicker, { fontSize: s(12), color: COLORS.blue }]} numberOfLines={1}>TEACHER FEEDBACK</Text>
                        </View>
                        {stars > 0 ? (
                          <View style={{ flexDirection: 'row', gap: 2 }} accessible accessibilityLabel={`${stars} out of 5 stars`}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Ionicons key={n} name={n <= stars ? 'star' : 'star-outline'} size={s(18)} color={n <= stars ? COLORS.gold : COLORS.goldDark} />
                            ))}
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.hand, { fontSize: s(28), lineHeight: s(32), marginTop: s(6) }]}>
                        {sub.teacher_feedback || 'Reviewed without a written comment.'}
                      </Text>
                      {reviewer ? <Text style={[styles.sign, { fontSize: s(18) }]}>— {reviewer}</Text> : null}
                    </View>
                  ) : (
                    <View style={[styles.waiting, { marginTop: s(14), padding: s(12), gap: s(10) }]}>
                      <Ionicons name="hourglass-outline" size={s(18)} color={COLORS.goldDark} />
                      <Text style={[styles.body, { flex: 1, fontSize: s(14), lineHeight: s(20) }]}>
                        Waiting for your teacher. You’ll get a notification when the review is ready.
                      </Text>
                    </View>
                  )}
                </View>
              </FadeIn>

              {/* actions */}
              {progressId ? (
                <FadeIn delay={160}>
                  <PressableScale
                    onPress={() => router.push(`/(student)/quest/${progressId}/overview` as any)}
                    style={[styles.btn, redo ? styles.btnRed : styles.btnOutline, { marginTop: s(18), minHeight: Math.max(48, s(52)) }]}
                    accessibilityRole="button"
                  >
                    <Ionicons name={redo ? 'refresh' : 'map-outline'} size={s(18)} color={redo ? COLORS.paper : COLORS.chalk} />
                    <Text style={[styles.btnText, { fontSize: s(16), color: redo ? COLORS.paper : COLORS.chalk }]}>{redo ? 'Redo this quest' : 'View quest'}</Text>
                  </PressableScale>
                </FadeIn>
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>

      {/* full-screen photo: tap anywhere to close */}
      <Modal visible={zoom} transparent animationType="fade" onRequestClose={() => setZoom(false)} statusBarTranslucent>
        <Pressable style={styles.zoomOverlay} onPress={() => setZoom(false)} accessibilityLabel="Close photo">
          {sub ? <Image source={{ uri: sub.image_url }} style={styles.zoomImage} resizeMode="contain" /> : null}
          <View style={[styles.zoomClose, { top: insets.top + 12 }]}>
            <Ionicons name="close" size={22} color="#fff" />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const shadow = (o: number, r: number, y: number, e: number) =>
  Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: o, shadowRadius: r, shadowOffset: { width: 0, height: y } },
    default: { elevation: e },
  }) as object;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.woodDark },
  row: { flexDirection: 'row', alignItems: 'center' },
  backBtn: { backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', ...shadow(0.3, 4, 2, 4) },
  kicker: { fontFamily: FONT.heavy, letterSpacing: 1.4, includeFontPadding: false },
  title: { fontFamily: FONT.display, color: COLORS.paper },

  errorBox: { backgroundColor: COLORS.paper, borderRadius: 8, padding: 10, borderLeftWidth: 4, borderLeftColor: COLORS.red },
  errorText: { fontFamily: FONT.bold, color: COLORS.redLabel },

  photoFrame: { backgroundColor: '#FFFDF7', transform: [{ rotate: '1deg' }], ...shadow(0.5, 14, 10, 10) },
  stamps: { position: 'absolute', flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: '75%' },
  stamp: { backgroundColor: '#FFFDF7', borderWidth: 2, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2, ...shadow(0.3, 3, 2, 3) },
  stampText: { fontFamily: FONT.heavy, letterSpacing: 1, includeFontPadding: false },
  expand: {
    position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(43,33,24,0.7)',
    alignItems: 'center', justifyContent: 'center',
  },
  caption: { fontFamily: FONT.chalk, color: COLORS.muted, marginHorizontal: 2 },

  ticket: { backgroundColor: COLORS.paper, borderRadius: 4, ...shadow(0.45, 12, 8, 8) },
  dt: { fontFamily: FONT.heavy, letterSpacing: 1.2, color: COLORS.redLabel },
  dd: { flex: 1, fontFamily: FONT.heavy, color: COLORS.ink },
  aiBox: { borderWidth: 2, borderStyle: 'dashed', borderRadius: 8 },
  body: { fontFamily: FONT.body, color: COLORS.body },

  note: {
    backgroundColor: '#FFF6D8', borderLeftWidth: 3, borderLeftColor: '#D9776B', overflow: 'hidden', transform: [{ rotate: '0.6deg' }],
    ...shadow(0.18, 6, 4, 3),
  },
  noteLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(63,110,154,0.22)' },
  hand: { fontFamily: FONT.chalk, color: COLORS.ink },
  sign: { fontFamily: FONT.chalk, color: COLORS.label, marginTop: 4 },
  waiting: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, backgroundColor: COLORS.paperInset },

  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10 },
  btnText: { fontFamily: FONT.heavy, includeFontPadding: false },
  btnRed: { backgroundColor: COLORS.red, borderBottomWidth: 4, borderBottomColor: COLORS.redShadow },
  btnOutline: { borderWidth: 2, borderColor: COLORS.chalkMuted },

  zoomOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  zoomImage: { width: '100%', height: '85%' },
  zoomClose: { position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
});