// mobile/app/(student)/quest/[id]/overview.tsx
// Quest overview in the café style (QuestOverview canvas):
//   - sticky top bar: back button + "QUEST OVERVIEW"; a wood backdrop fades in once the page scrolls
//   - pinned paper ticket: cover polaroid, title, quest type · group, progress (gold = going, green = done),
//     "x/y steps", and ABOUT THIS QUEST under a dashed line
//   - chalkboard "View sample table setting" pill
//   - steps as a timeline: plate-like nodes on a rail, each step on a tilted paper card
//       done = green node + DONE stamp + "Review", current = gold node + UP NEXT stamp + red button, locked = grey + lock
//   - the final-output chalkboard (SubmitOutputCard) once every step is done
// Sizes scale with the phone width; all motion runs on the native driver.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, Image, RefreshControl, StyleSheet, Animated, Easing, useWindowDimensions, Platform, LayoutChangeEvent,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Stop, Rect, Pattern, Line } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { getProgressDetail } from '../../../../src/api/assignments';
import { QuestProgressDetail, ProgressStep } from '../../../../src/types/assignments';
import SubmitOutputCard from '../../../../src/components/SubmitOutputCard';
import { useCoachTarget, useScreenTour, useCoachScroller } from '../../../../src/components/CoachTour';
import QuestCover from '../../../../src/components/QuestCover';
import TableSettingReference, { ReferenceButton, FAMILIARIZE_SECONDS } from '../../../../src/components/TableSettingReference';
import { FadeIn, PressableScale, Confetti, motionReduced } from '../../../../src/components/Motion';
import CafeLoader from '../../../../src/components/CafeLoader';
import StepPoints, { stepPointsFor } from '../../../../src/components/StepPoints';
import { COLORS, FONT } from '../../../../src/theme/theme';

const BG = require('../../../../assets/images/home-bg4.jpg'); // same café picture as Home
const MAX_CONTENT_W = 560;

const checkedCount = (step: ProgressStep) => step.checklist_items.filter((i) => i.is_checked).length;

function modeLabel(mode: string) {
  const m = (mode || '').toLowerCase();
  if (m.includes('group')) return 'Group Quest';
  if (m.includes('solo') || m.includes('individual')) return 'Individual Quest';
  return m ? `${m.charAt(0).toUpperCase()}${m.slice(1)} Quest` : 'Quest';
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Progress bar that grows to its value (scaleX from the left edge, native driver). */
function GrowBar({ percent, color, height, delay = 150 }: { percent: number; color: string; height: number; delay?: number }) {
  const [w, setW] = useState(0);
  const v = useRef(new Animated.Value(motionReduced() ? 1 : 0)).current;
  const p = Math.max(0, Math.min(100, percent)) / 100;
  useEffect(() => {
    if (motionReduced()) { v.setValue(1); return; }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 750, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [p, v, delay]);
  return (
    <View style={[styles.barOuter, { height, borderRadius: height / 2 }]} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? (
        <Animated.View
          style={{
            position: 'absolute', left: 0, top: 0, bottom: 0, width: w, borderRadius: height / 2, backgroundColor: color,
            transform: [{ translateX: -w / 2 }, { scaleX: Animated.multiply(v, p) as any }, { translateX: w / 2 }],
          }}
        />
      ) : null}
    </View>
  );
}

export default function QuestOverview() {
  const target = useCoachTarget();
  useScreenTour('student-overview');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.22));
  const s = (v: number) => Math.round(v * k);
  const pad = s(16);

  // [id] is the QuestProgress id (what Home and the Quests tab push), not the quest id
  const { id } = useLocalSearchParams<{ id: string }>();
  const progressId = Number(id);

  const [progress, setProgress] = useState<QuestProgressDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [headerH, setHeaderH] = useState(insets.top + s(60));

  // Confetti only when the quest becomes completed while this screen is open
  const wasOpen = useRef<boolean | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (!progress) return;
    const done = !!progress.completed_at;
    if (wasOpen.current === false && done) setCelebrate(true);
    wasOpen.current = done;
  }, [progress?.completed_at, !!progress]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sample table setting: shown for a minute when a quest is first opened (0% done), reopenable any time
  const [refOpen, setRefOpen] = useState(false);
  const [refTimed, setRefTimed] = useState(false);
  const refShown = useRef(false);
  const refSetups = progress?.quest_reference_setups ?? [];
  useEffect(() => {
    if (!progress || refShown.current) return;
    refShown.current = true;
    if (refSetups.length > 0 && progress.percent_complete === 0 && !progress.completed_at) {
      setRefTimed(true);
      setRefOpen(true);
    }
  }, [!!progress]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setError('');
    try {
      setProgress(await getProgressDetail(progressId));
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not load this quest.');
    }
  }, [progressId]);

  // Refetch whenever this screen regains focus (e.g. coming back from a step)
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

  function openStep(step: ProgressStep) {
    if (step.status === 'locked') return;
    router.push(`/(student)/quest/${progressId}/step/${step.id}` as any);
  }

  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/(student)/(tabs)/quests' as any));

  // sticky bar backdrop
  const scrollY = useRef(new Animated.Value(0)).current;
  const pageRef = useRef<any>(null);
  useCoachScroller(['overview-first', 'submit-card'], pageRef, scrollY);
  const backdrop = scrollY.interpolate({ inputRange: [0, s(40)], outputRange: [0, 1], extrapolate: 'clamp' });
  // the café picture drifts a little slower than the page (parallax)
  const photoH = s(760);
  const photoShift = scrollY.interpolate({ inputRange: [-200, 0, photoH], outputRange: [-100, 0, photoH * 0.35], extrapolate: 'clamp' });

  const steps = progress?.steps ?? [];
  const pointsMap = stepPointsFor(steps);
  const doneSteps = steps.filter((st) => st.status === 'completed').length;
  const currentStepId = steps.find((st) => st.status === 'available')?.id ?? null;
  const allDone = !!progress?.completed_at || (steps.length > 0 && doneSteps === steps.length);
  const NODE = Math.max(40, s(44));
  const RAIL = Math.max(5, s(6));

  return (
    <View style={styles.screen}>
      {/* wood floor with planks (fixed) */}
      <Svg width={winW} height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <Pattern id="ovPlanks" width={s(64)} height={10} patternUnits="userSpaceOnUse">
            <Line x1="1" y1="0" x2="1" y2="10" stroke="rgba(0,0,0,0.18)" strokeWidth={2} />
          </Pattern>
        </Defs>
        <Rect x="0" y="0" width={winW} height="100%" fill={COLORS.woodFloor} />
        <Rect x="0" y="0" width={winW} height="100%" fill="url(#ovPlanks)" />
      </Svg>

      {isLoading ? (
        <CafeLoader />
      ) : (
        <Animated.ScrollView
          ref={pageRef}
          contentContainerStyle={{ paddingTop: headerH + s(14), paddingBottom: insets.bottom + s(40), alignItems: 'center' }}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} progressViewOffset={headerH} />
          }
        >
          {/* café picture at the top of the page, fading into the wood floor */}
          <Animated.View pointerEvents="none" style={[styles.photo, { width: winW, height: photoH, left: 0, transform: [{ translateY: photoShift }] }]}>
            <Image source={BG} resizeMode="cover" style={{ width: winW, height: photoH }} />
            <Svg width={winW} height={photoH} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id="ovDim" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#24160E" stopOpacity="0.5" />
                  <Stop offset="0.55" stopColor="#24160E" stopOpacity="0.7" />
                  <Stop offset="1" stopColor={COLORS.woodFloor} stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width={winW} height={photoH} fill="url(#ovDim)" />
            </Svg>
          </Animated.View>

          <View style={{ width: contentW, paddingHorizontal: pad }}>
            {error ? (
              <View style={styles.errorBox}><Text style={[styles.errorText, { fontSize: s(13) }]}>{error}</Text></View>
            ) : null}

            {progress ? (
              <>
                {/* ---------- quest ticket ---------- */}
                <FadeIn distance={10}>
                  <View style={[styles.ticket, { padding: s(14), paddingTop: s(18), marginTop: s(8) }]}>
                    <View style={[styles.pin, { width: s(18), height: s(18), borderRadius: s(9), marginLeft: -s(9) }]} />
                    <View style={[styles.row, { gap: s(14) }]}>
                      <View style={[styles.polaroid, { padding: s(4), paddingBottom: s(12) }]}>
                        <QuestCover url={progress.quest_cover_image_url} style={{ width: s(76), height: s(76), borderRadius: 1 }} iconSize={s(30)} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.questTitle, { fontSize: s(21), lineHeight: s(25) }]} numberOfLines={3}>{progress.quest_title}</Text>
                        <Text style={[styles.questMode, { fontSize: s(13), marginTop: s(4) }]} numberOfLines={1}>
                          {modeLabel(progress.quest_mode)}{progress.group_name ? ` · ${progress.group_name}` : ''}
                        </Text>
                        <View style={[styles.row, { gap: s(8), marginTop: s(8) }]}>
                          <View style={{ flex: 1 }}>
                            <GrowBar percent={progress.percent_complete} color={allDone ? COLORS.greenBright : COLORS.gold} height={s(8)} />
                          </View>
                          <Text style={[styles.stepsCount, { fontSize: s(12), color: allDone ? COLORS.greenText : COLORS.goldDark }]}>
                            {steps.length > 0 ? `${doneSteps}/${steps.length} steps` : `${Math.round(progress.percent_complete)}%`}
                          </Text>
                        </View>
                        {progress.due_date && !allDone ? (
                          <Text style={[styles.due, { fontSize: s(12), marginTop: s(5) }]}>Due {formatDate(progress.due_date)}</Text>
                        ) : null}
                      </View>
                    </View>
                    {progress.quest_description ? (
                      <View style={[styles.about, { marginTop: s(14), paddingTop: s(10) }]}>
                        <Text style={[styles.kicker, { fontSize: s(11) }]}>ABOUT THIS QUEST</Text>
                        <Text style={[styles.aboutText, { fontSize: s(15), lineHeight: s(21), marginTop: s(3) }]}>{progress.quest_description}</Text>
                      </View>
                    ) : null}
                  </View>
                </FadeIn>

                {refSetups.length > 0 && progress.review_status !== 'reviewed' ? (
                  <FadeIn delay={80} style={{ marginTop: s(20), alignItems: 'center' }}>
                    <ReferenceButton k={k} onPress={() => { setRefTimed(false); setRefOpen(true); }} />
                  </FadeIn>
                ) : null}

                {/* ---------- steps ---------- */}
                <View style={{ marginTop: s(22) }}>
                  {steps.length === 0 ? (
                    <Text style={[styles.empty, { fontSize: s(14) }]}>This quest has no steps yet.</Text>
                  ) : null}

                  {steps.map((step, index) => {
                    const isLocked = step.status === 'locked';
                    const isDone = step.status === 'completed';
                    const isCurrent = step.id === currentStepId;
                    const isLast = index === steps.length - 1;
                    const checked = checkedCount(step);
                    const total = step.checklist_items.length;
                    const segments = Math.min(total, 10);
                    const filled = total > 0 ? Math.round((checked / total) * segments) : 0;
                    const prevOrder = index > 0 ? steps[index - 1].step_order : null;
                    const rim = isDone ? '#5FB07F' : isCurrent ? COLORS.gold : COLORS.locked;
                    const btnText = isDone ? 'Review' : checked > 0 ? 'Continue' : 'Start step';

                    return (
                      <FadeIn key={step.id} delay={120 + Math.min(index, 8) * 80}>
                        <View style={[styles.row, { alignItems: 'flex-start', gap: s(12), paddingBottom: s(16) }]}>
                          {/* rail down to the next step */}
                          {!isLast ? (
                            <View
                              style={[styles.rail, {
                                left: NODE / 2 - RAIL / 2, top: NODE - 4, width: RAIL, borderRadius: RAIL / 2,
                                backgroundColor: isDone ? '#5FB07F' : 'rgba(251,243,226,0.28)',
                              }]}
                            />
                          ) : null}

                          {/* node */}
                          <View style={[styles.node, { width: NODE, height: NODE, borderRadius: NODE / 2, borderWidth: Math.max(4, s(5)), borderColor: rim }]}>
                            {isDone ? (
                              <Ionicons name="checkmark" size={s(20)} color={COLORS.greenText} />
                            ) : isLocked ? (
                              <Ionicons name="lock-closed" size={s(16)} color={COLORS.faint} />
                            ) : (
                              <Text style={[styles.nodeNum, { fontSize: s(16) }]}>{step.step_order}</Text>
                            )}
                          </View>

                          {/* card */}
                          <View style={{ flex: 1, minWidth: 0 }} {...(isCurrent ? target('overview-first') : {})}>
                            <PressableScale
                              onPress={() => openStep(step)}
                              disabled={isLocked}
                              scaleTo={isLocked ? 1 : 0.97}
                              accessibilityRole="button"
                              accessibilityState={{ disabled: isLocked }}
                              accessibilityLabel={`Step ${step.step_order}: ${step.title}. ${isDone ? 'Done' : isLocked ? 'Locked' : isCurrent ? 'Up next' : ''}`}
                              style={[
                                styles.card,
                                { padding: s(14), paddingTop: s(12), transform: [{ rotate: index % 2 ? '0.6deg' : '-0.6deg' }] },
                                isLocked && styles.cardLocked,
                                isCurrent && styles.cardCurrent,
                              ]}
                            >
                              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                                <Text style={[styles.kicker, { fontSize: s(12) }, isLocked && { color: COLORS.faint }]}>STEP {step.step_order}</Text>
                                {isDone ? (
                                  <View style={[styles.stamp, { borderColor: COLORS.greenText }]}>
                                    <Text style={[styles.stampText, { fontSize: s(11), color: COLORS.greenText }]}>DONE</Text>
                                  </View>
                                ) : isCurrent ? (
                                  <View style={[styles.stamp, { borderColor: COLORS.red }]}>
                                    <Text style={[styles.stampText, { fontSize: s(11), color: COLORS.red }]}>UP NEXT</Text>
                                  </View>
                                ) : null}
                              </View>

                              <Text style={[styles.stepTitle, { fontSize: s(18), lineHeight: s(22), marginTop: s(4) }, isLocked && { color: COLORS.muted }]}>
                                {step.title}
                              </Text>
                              {pointsMap[step.id] && (pointsMap[step.id].pts > 0 || pointsMap[step.id].badge) ? (
                                <View style={{ marginTop: s(4), opacity: isLocked ? 0.7 : 1 }}>
                                  <StepPoints info={pointsMap[step.id]} size={s(11)} />
                                </View>
                              ) : null}
                              {step.instruction ? (
                                <Text style={[styles.stepDesc, { fontSize: s(14), lineHeight: s(20), marginTop: s(4) }]} numberOfLines={2}>
                                  {step.instruction}
                                </Text>
                              ) : null}

                              {isLocked ? (
                                <View style={[styles.row, { gap: 6, marginTop: s(10) }]}>
                                  <Ionicons name="lock-closed" size={s(14)} color={COLORS.faint} />
                                  <Text style={[styles.lockHint, { fontSize: s(13) }]}>Finish Step {prevOrder} to unlock</Text>
                                </View>
                              ) : (
                                <>
                                  {total > 0 ? (
                                    <View style={[styles.row, { gap: s(8), marginTop: s(10) }]}>
                                      <View style={[styles.row, { flex: 1, gap: 4 }]}>
                                        {Array.from({ length: segments }).map((_, j) => (
                                          <View
                                            key={j}
                                            style={[styles.seg, { height: s(7) }, j < filled && { backgroundColor: isDone ? COLORS.greenBright : COLORS.gold }]}
                                          />
                                        ))}
                                      </View>
                                      <Text style={[styles.segCount, { fontSize: s(12), color: isDone ? COLORS.greenText : COLORS.body }]}>{checked}/{total}</Text>
                                    </View>
                                  ) : null}
                                  <View
                                    style={[
                                      styles.stepBtn,
                                      { minHeight: Math.max(40, s(40)), paddingHorizontal: s(14), marginTop: s(10) },
                                      isDone && styles.stepBtnDone,
                                      isCurrent && styles.stepBtnCurrent,
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.stepBtnText,
                                        { fontSize: s(14) },
                                        { color: isCurrent ? COLORS.paper : isDone ? COLORS.greenDark : COLORS.ink },
                                      ]}
                                    >
                                      {btnText}
                                    </Text>
                                    <Ionicons name="arrow-forward" size={s(14)} color={isCurrent ? COLORS.paper : isDone ? COLORS.greenDark : COLORS.ink} />
                                  </View>
                                </>
                              )}
                            </PressableScale>
                          </View>
                        </View>
                      </FadeIn>
                    );
                  })}
                </View>

                {progress.completed_at ? (
                  <FadeIn delay={200} style={{ marginTop: s(8) }}>
                    <SubmitOutputCard progress={progress} />
                  </FadeIn>
                ) : null}
              </>
            ) : null}
          </View>
        </Animated.ScrollView>
      )}

      {/* sticky top bar */}
      <View
        style={[styles.topBar, { paddingTop: insets.top + s(8), paddingBottom: s(10) }]}
        onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.topBarBackdrop, { opacity: backdrop }]} />
        <View style={[styles.row, { width: contentW, paddingHorizontal: pad, gap: s(12) }]}>
          <PressableScale
            onPress={goBack}
            scaleTo={0.9}
            style={[styles.backBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)), borderRadius: Math.max(22, s(22)) }]}
            accessibilityRole="button"
            accessibilityLabel="Back to quests"
          >
            <Ionicons name="chevron-back" size={s(22)} color={COLORS.ink} />
          </PressableScale>
          <Text style={[styles.barTitle, { fontSize: s(26) }]} numberOfLines={1} adjustsFontSizeToFit>Quest Overview</Text>
        </View>
      </View>

      <TableSettingReference
        visible={refOpen}
        setups={refSetups}
        seconds={refTimed ? FAMILIARIZE_SECONDS : undefined}
        onClose={() => setRefOpen(false)}
      />
      <Confetti active={celebrate} onDone={() => setCelebrate(false)} />
    </View>
  );
}

const shadow = (o: number, r: number, y: number, e: number) =>
  Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: o, shadowRadius: r, shadowOffset: { width: 0, height: y } },
    default: { elevation: e },
  }) as object;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.woodFloor },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  photo: { position: 'absolute', top: 0 },

  topBar: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', zIndex: 20 },
  topBarBackdrop: { backgroundColor: 'rgba(58,36,24,0.94)', borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.25)' },
  backBtn: { backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', ...shadow(0.3, 4, 2, 4) },
  barTitle: { flex: 1, fontFamily: FONT.display, color: COLORS.paper }, // same as the Quests screen title

  errorBox: { backgroundColor: COLORS.paper, borderRadius: 8, padding: 10, marginBottom: 12, borderLeftWidth: 4, borderLeftColor: COLORS.red },
  errorText: { fontFamily: FONT.bold, color: COLORS.redLabel },

  ticket: { backgroundColor: COLORS.paper, borderRadius: 4, transform: [{ rotate: '-0.8deg' }], ...shadow(0.5, 14, 10, 10) },
  pin: { position: 'absolute', top: -10, left: '50%', backgroundColor: COLORS.red, borderBottomWidth: 3, borderBottomColor: COLORS.redShadow, zIndex: 2 },
  polaroid: { backgroundColor: '#FFFDF7', transform: [{ rotate: '-3deg' }], ...shadow(0.3, 5, 3, 4) },
  questTitle: { fontFamily: FONT.display, color: COLORS.ink },
  questMode: { fontFamily: FONT.heavy, color: COLORS.muted },
  stepsCount: { fontFamily: FONT.heavy },
  due: { fontFamily: FONT.bold, color: COLORS.label },
  about: { borderTopWidth: 2, borderStyle: 'dashed', borderTopColor: COLORS.dash },
  kicker: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.redLabel },
  aboutText: { fontFamily: FONT.bold, color: COLORS.ink },
  barOuter: { backgroundColor: COLORS.track, overflow: 'hidden' },

  empty: { fontFamily: FONT.bold, color: COLORS.chalkMuted, textAlign: 'center', marginTop: 10 },

  rail: { position: 'absolute', bottom: -4 },
  node: {
    backgroundColor: '#FFFDF7', alignItems: 'center', justifyContent: 'center', zIndex: 1,
    ...shadow(0.45, 8, 4, 6),
  },
  nodeNum: { fontFamily: FONT.heavy, color: COLORS.ink, includeFontPadding: false },

  card: { backgroundColor: COLORS.paper, borderRadius: 4, ...shadow(0.4, 10, 6, 7) },
  cardCurrent: { borderWidth: 2, borderColor: COLORS.gold },
  cardLocked: { backgroundColor: COLORS.paperInset, opacity: 0.82 },
  stamp: { borderWidth: 2, borderRadius: 4, paddingHorizontal: 6, transform: [{ rotate: '-4deg' }] },
  stampText: { fontFamily: FONT.heavy, letterSpacing: 1.2, includeFontPadding: false },
  stepTitle: { fontFamily: FONT.display, color: COLORS.ink },
  stepDesc: { fontFamily: FONT.body, color: COLORS.body },
  lockHint: { fontFamily: FONT.bold, color: COLORS.faint },
  seg: { flex: 1, borderRadius: 4, backgroundColor: COLORS.track },
  segCount: { fontFamily: FONT.heavy },
  stepBtn: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999,
    borderWidth: 2, borderColor: COLORS.dash,
  },
  stepBtnDone: { borderColor: COLORS.green },
  stepBtnCurrent: { backgroundColor: COLORS.red, borderColor: COLORS.red, borderBottomWidth: 4, borderBottomColor: COLORS.redShadow },
  stepBtnText: { fontFamily: FONT.heavy, includeFontPadding: false },
});