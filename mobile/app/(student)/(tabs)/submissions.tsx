// mobile/app/(student)/(tabs)/submissions.tsx
// Submissions in the café style (SubmissionsV2 canvas): compact list, details on their own screen.
//   - top: back button, "Submissions" + "your group's finished work"
//   - Waiting / Reviewed tabs (sliding pill)
//   - one paper card per submission: photo polaroid, quest title, date, AI stamp, teacher stars (reviewed),
//     a REDO stamp when the teacher asked for a new photo; tap → /submission/[id]
// Sizes scale with the phone width; all motion runs on the native driver.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Image, RefreshControl, StyleSheet, Animated, Pressable, useWindowDimensions, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { refreshClasses, inSelectedClass, useClassScope } from '../../../src/utils/selectedClass';
import { FadeIn, PressableScale, motionReduced } from '../../../src/components/Motion';
import { useAuth } from '../../../src/context/AuthContext';
import { getSubmissions } from '../../../src/api/submissions';
import { Submission } from '../../../src/types/submissions';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import { CAFE_BG } from '../../../src/components/CafeLoader';
import BlockLoader from '../../../src/components/BlockLoader';
import { rememberSubmissions, isLatestFor, formatWhen } from '../../../src/utils/submissionCache';
import { COLORS, FONT } from '../../../src/theme/theme';

const MAX_CONTENT_W = 560;
type Tab = 'waiting' | 'reviewed';

function Stars({ n, size }: { n: number; size: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }} accessible accessibilityLabel={`${n} out of 5 stars from your teacher`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} name={i <= n ? 'star' : 'star-outline'} size={size} color={i <= n ? COLORS.gold : COLORS.goldDark} />
      ))}
    </View>
  );
}

function Stamp({ text, color, size, tilt = '-3deg' }: { text: string; color: string; size: number; tilt?: string }) {
  return (
    <View style={[styles.stamp, { borderColor: color, transform: [{ rotate: tilt }] }]}>
      <Text style={[styles.stampText, { color, fontSize: size }]} numberOfLines={1}>{text}</Text>
    </View>
  );
}

function Tabs({ value, onChange, counts, k }: { value: Tab; onChange: (t: Tab) => void; counts: Record<Tab, number>; k: number }) {
  const [w, setW] = useState(0);
  const half = w / 2;
  const x = useRef(new Animated.Value(value === 'waiting' ? 0 : 1)).current;
  useEffect(() => {
    const to = value === 'waiting' ? 0 : 1;
    if (motionReduced()) { x.setValue(to); return; }
    Animated.spring(x, { toValue: to, useNativeDriver: true, speed: 18, bounciness: 5 }).start();
  }, [value, x]);
  const H = Math.max(44, Math.round(44 * k));
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      <View style={{ flexDirection: 'row' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {half > 0 ? (
          <Animated.View
            style={[styles.tabThumb, { width: half, height: H, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, half] }) }] }]}
          />
        ) : null}
        {(['waiting', 'reviewed'] as const).map((t) => {
          const on = value === t;
          return (
            <Pressable
              key={t}
              onPress={() => onChange(t)}
              style={[styles.tabBtn, { height: H }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.tabText, { fontSize: Math.round(14 * k), color: on ? COLORS.ink : '#EAD9BC' }]} numberOfLines={1}>
                {t === 'waiting' ? 'Waiting' : 'Reviewed'} ({counts[t]})
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function StudentSubmissions() {
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scope = useClassScope();
  const { width: winW, height: winH } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.22));
  const s = (v: number) => Math.round(v * k);
  const pad = s(16);

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [tab, setTab] = useState<Tab>('waiting');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const pickedTab = useRef(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [, list] = await Promise.all([refreshClasses(user!.id), getSubmissions()]);
      rememberSubmissions(list);
      setSubmissions(list);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not load your submissions.');
    }
  }, [user?.id]);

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

  const classSubs = useMemo(
    () => submissions
      .filter((x) => inSelectedClass(scope, x.group))
      .sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()),
    [submissions, scope],
  );
  const lists = useMemo(() => ({
    waiting: classSubs.filter((x) => !x.is_reviewed),
    reviewed: classSubs.filter((x) => x.is_reviewed),
  }), [classSubs]);

  // open on Reviewed when nothing is waiting (only the first time; after that the student's pick stays)
  useEffect(() => {
    if (pickedTab.current || isLoading) return;
    pickedTab.current = true;
    if (lists.waiting.length === 0 && lists.reviewed.length > 0) setTab('reviewed');
  }, [isLoading, lists.waiting.length, lists.reviewed.length]);

  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/(student)/(tabs)/home' as any));
  const shown = lists[tab];

  return (
    <View style={styles.screen}>
      {/* fixed café background */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image source={CAFE_BG} resizeMode="cover" style={{ width: winW, height: winH }} fadeDuration={0} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(36,22,14,0.66)' }]} />
      </View>

      {/* header */}
      <View style={{ paddingTop: insets.top + s(8), alignItems: 'center' }}>
        <View style={{ width: contentW, paddingHorizontal: pad }}>
          <View style={[styles.row, { gap: s(12) }]}>
            <PressableScale
              onPress={goBack}
              scaleTo={0.9}
              style={[styles.backBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)), borderRadius: Math.max(22, s(22)) }]}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="chevron-back" size={s(22)} color={COLORS.ink} />
            </PressableScale>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, { fontSize: s(26) }]} numberOfLines={1} adjustsFontSizeToFit>Submissions</Text>
              <Text style={[styles.subtitle, { fontSize: s(18), lineHeight: s(21) }]} numberOfLines={1}>your group’s finished work</Text>
            </View>
          </View>
          {!isLoading ? (
            <View style={{ marginTop: s(16) }}>
              <Tabs value={tab} onChange={setTab} counts={{ waiting: lists.waiting.length, reviewed: lists.reviewed.length }} k={k} />
            </View>
          ) : null}
        </View>
      </View>

      {isLoading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><BlockLoader light size={44} /></View>
      ) : (
        <Animated.ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ alignItems: 'center', paddingTop: s(20), paddingBottom: NAV_CLEARANCE + s(12) }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} />}
        >
          <View style={{ width: contentW, paddingHorizontal: pad, gap: s(14) }}>
            {error ? (
              <View style={styles.errorBox}><Text style={[styles.errorText, { fontSize: s(13) }]}>{error}</Text></View>
            ) : null}

            {shown.length === 0 ? (
              <FadeIn key={`empty-${tab}`} style={[styles.emptyBoard, { padding: s(20), borderWidth: s(6) }]}>
                <Ionicons name={classSubs.length === 0 ? 'camera-outline' : tab === 'waiting' ? 'checkmark-done' : 'hourglass-outline'} size={s(32)} color={COLORS.goldLight} />
                <Text style={[styles.emptyTitle, { fontSize: s(28) }]}>
                  {classSubs.length === 0 ? 'No photos yet' : tab === 'waiting' ? 'Nothing waiting' : 'No reviews yet'}
                </Text>
                <Text style={[styles.emptySub, { fontSize: s(14), lineHeight: s(20) }]}>
                  {classSubs.length === 0
                    ? 'When your group leader sends your final photo, it shows up here with your teacher’s feedback.'
                    : tab === 'waiting'
                      ? 'Your teacher has reviewed everything you sent.'
                      : 'Reviewed photos will show up here.'}
                </Text>
              </FadeIn>
            ) : (
              shown.map((sub, idx) => {
                const accepted = sub.classifier_result === 'ACCEPTED';
                const aiChecked = !!sub.classifier_result && sub.confidence_score > 0;
                const redo = sub.is_reviewed && sub.resubmission_requested && isLatestFor(sub, submissions);
                const tilt = idx % 2 ? '2deg' : '-2deg';
                return (
                  <FadeIn key={`${tab}-${sub.id}`} delay={Math.min(idx, 6) * 60}>
                    <PressableScale
                      onPress={() => router.push(`/(student)/submission/${sub.id}` as any)}
                      scaleTo={0.97}
                      accessibilityRole="button"
                      accessibilityLabel={`${sub.quest_title}, sent ${formatWhen(sub.submitted_at)}${sub.is_reviewed ? `, reviewed${sub.teacher_rating ? `, ${sub.teacher_rating} stars` : ''}` : ', waiting for your teacher'}`}
                      style={[
                        styles.card,
                        { padding: s(12), paddingLeft: s(14), gap: s(14), borderLeftColor: redo ? COLORS.red : sub.is_reviewed ? COLORS.blue : COLORS.gold },
                      ]}
                    >
                      <View style={[styles.polaroid, { padding: s(4), paddingBottom: s(12), transform: [{ rotate: tilt }] }]}>
                        <Image source={{ uri: sub.image_url }} style={{ width: s(72), height: s(72), backgroundColor: COLORS.paperInset }} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.cardTitle, { fontSize: s(16), lineHeight: s(20) }]} numberOfLines={2}>{sub.quest_title}</Text>
                        <Text style={[styles.when, { fontSize: s(16), lineHeight: s(20) }]} numberOfLines={1}>{formatWhen(sub.submitted_at)}</Text>
                        <View style={[styles.row, { flexWrap: 'wrap', gap: s(6), marginTop: s(4) }]}>
                          {aiChecked ? (
                            <Stamp text={accepted ? 'AI APPROVED' : 'AI: FOR REVIEW'} color={accepted ? COLORS.greenText : COLORS.flagged} size={s(10)} />
                          ) : null}
                          {redo ? <Stamp text="REDO" color={COLORS.red} size={s(10)} tilt="2deg" /> : null}
                          {sub.is_reviewed && sub.teacher_rating ? <Stars n={sub.teacher_rating} size={s(13)} /> : null}
                        </View>
                      </View>
                      <Ionicons name="chevron-forward" size={s(18)} color={COLORS.faint} />
                    </PressableScale>
                  </FadeIn>
                );
              })
            )}
          </View>
        </Animated.ScrollView>
      )}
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
  title: { fontFamily: FONT.display, color: COLORS.paper },
  subtitle: { fontFamily: FONT.chalk, color: COLORS.goldLight },

  tabs: { padding: 4, borderRadius: 12, backgroundColor: COLORS.ink },
  tabThumb: { position: 'absolute', left: 0, top: 0, borderRadius: 9, backgroundColor: COLORS.chalk },
  tabBtn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontFamily: FONT.heavy, includeFontPadding: false },

  errorBox: { backgroundColor: COLORS.paper, borderRadius: 8, padding: 10, borderLeftWidth: 4, borderLeftColor: COLORS.red },
  errorText: { fontFamily: FONT.bold, color: COLORS.redLabel },

  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.paper, borderRadius: 4, borderLeftWidth: 5,
    ...shadow(0.45, 10, 6, 7),
  },
  polaroid: { backgroundColor: '#FFFDF7', ...shadow(0.3, 4, 3, 4) },
  cardTitle: { fontFamily: FONT.display, color: COLORS.ink },
  when: { fontFamily: FONT.chalk, color: COLORS.label },
  stamp: { backgroundColor: '#FFFDF7', borderWidth: 2, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  stampText: { fontFamily: FONT.heavy, letterSpacing: 1, includeFontPadding: false },

  emptyBoard: { alignItems: 'center', gap: 8, borderRadius: 10, backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, ...shadow(0.35, 10, 6, 7) },
  emptyTitle: { fontFamily: FONT.chalk, color: COLORS.goldLight, textAlign: 'center' },
  emptySub: { fontFamily: FONT.body, color: COLORS.chalkMuted, textAlign: 'center' },
});