// mobile/app/(student)/quest/[id]/step/[stepId].tsx  (game HUD header + recipe page)
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, ActivityIndicator, StyleSheet, Alert, Animated, Easing, Vibration, Platform, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Stop, Rect, Path } from 'react-native-svg';
import { T, activeTheme } from '../../../../../src/theme/theme';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getProgressDetail, toggleChecklistItem } from '../../../../../src/api/assignments';
import { QuestProgressDetail } from '../../../../../src/types/assignments';
import SubmitOutputCard from '../../../../../src/components/SubmitOutputCard';
import { useCoachTarget, useScreenTour } from '../../../../../src/components/CoachTour';
import { AnimatedBar, Pop, PressableScale, Confetti, motionReduced } from '../../../../../src/components/Motion';
import BlockLoader from '../../../../../src/components/BlockLoader';

const GOLD = T('#F5B921');
const BROWN = T('#5C2C16');
const CARD_BROWN = activeTheme === 'school' ? '#15366B' : '#4A2E1D';
const GREEN = '#22C55E';
const DARK_GREEN = '#15803D';
const ORANGE = T('#EA580C');
const MUTED = T('#8A6A2A');

// recipe-page palette (the paper stays cream in both themes; accents follow the theme)
const PAPER = '#FCF6E3';
const PAPER_EDGE = activeTheme === 'school' ? '#9DB4D6' : '#D9C49A';
const INK = activeTheme === 'school' ? '#1F2F4D' : '#4A2E1D';
const INK_SOFT = activeTheme === 'school' ? '#5B6B88' : '#8A6A4A';
const RULE = activeTheme === 'school' ? '#C3D1E6' : '#DCCBA3';
const SERIF = Platform.select({ ios: 'Georgia', default: 'serif' });

const BG_GRADIENT: [string, string, string] = activeTheme === 'school' ? ['#F3F8FF', '#D9E7F8', '#FBF3D6'] : ['#FFF7E0', '#FFE9B5', '#FFD08A'];

// path of step nodes in the header
const NODE = 30;
const LINE = 16;
const PATH_STEP = NODE + LINE;

/** Gentle "tap me" pulse for the button that is ready (still when reduced motion is on). */
function Nudge({ active, children }: { active: boolean; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active || motionReduced()) { v.setValue(0); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, v]);
  return <Animated.View style={{ transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }] }}>{children}</Animated.View>;
}

/** Slides the new page in when the step changes (native driver only). */
function PageTurn({ pageKey, children }: { pageKey: number; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (motionReduced()) { v.setValue(1); return; }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [pageKey, v]);
  return (
    <Animated.View
      style={{
        opacity: v,
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['1.2deg', '0deg'] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** Cartoon green check mark (black outline + glossy highlights) shown when a step is done. */
function DoneCheck({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path
        d="M7 56 Q8 49 15 48 L24 52 L37 68 L76 11 Q83 2 92 7 L94 14 L47 91 Q41 99 33 93 L9 66 Q5 61 7 56 Z"
        fill="#4ADE6B" stroke="#111" strokeWidth={5} strokeLinejoin="round"
      />
      <Path d="M46 76 L82 22" stroke="#fff" strokeOpacity={0.75} strokeWidth={3} strokeLinecap="round" />
      <Path d="M86 15 L88 12" stroke="#fff" strokeOpacity={0.75} strokeWidth={3} strokeLinecap="round" />
      <Path d="M14 58 L18 61" stroke="#fff" strokeOpacity={0.75} strokeWidth={3} strokeLinecap="round" />
      <Path d="M36 82 L40 85" stroke="#fff" strokeOpacity={0.6} strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}

export default function QuestStepScreen() {
  const router = useRouter();
  const { width: screenW } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = screenW < 360; // small phones: tighter spacing, icon-only back button
  const target = useCoachTarget();
  useScreenTour('student-step'); // first-time tip
  const { id, stepId } = useLocalSearchParams<{ id: string; stepId: string }>();
  const progressId = Number(id);

  const [progress, setProgress] = useState<QuestProgressDetail | null>(null);
  const [currentStepId, setCurrentStepId] = useState(Number(stepId));
  const [showComplete, setShowComplete] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  // Checklist taps: the checkbox changes right away and the saves are sent to the server one
  // after another in the background, so fast taps are never ignored and nothing waits for the network.
  const [savingIds, setSavingIds] = useState<number[]>([]);
  const progressRef = useRef<QuestProgressDetail | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingSaves = useRef(0);
  const saveFailed = useRef(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const fresh = await getProgressDetail(progressId);
      progressRef.current = fresh;
      setProgress(fresh);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not load this step.');
    }
  }, [progressId]);

  useFocusEffect(
    useCallback(() => {
      load().finally(() => setIsLoading(false));
    }, [load])
  );

  const steps = progress?.steps ?? [];
  const stepIndex = steps.findIndex((s) => s.id === currentStepId);
  const step = stepIndex >= 0 ? steps[stepIndex] : null;
  const prevStep = stepIndex > 0 ? steps[stepIndex - 1] : null;
  const nextStep = stepIndex >= 0 && stepIndex < steps.length - 1 ? steps[stepIndex + 1] : null;

  // Step cleared: confetti the moment THIS step turns completed (not when just viewing a finished one)
  const [celebrate, setCelebrate] = useState(false);
  const prevStep_ = useRef<{ id: number; status: string } | null>(null);
  useEffect(() => {
    if (!step) return;
    const prev = prevStep_.current;
    if (prev && prev.id === step.id && prev.status === 'available' && step.status === 'completed') {
      setCelebrate(true);
      Vibration.vibrate([0, 30, 70, 30]);
    }
    prevStep_.current = { id: step.id, status: step.status };
  }, [step?.id, step?.status]);

  const pathRef = useRef<ScrollView>(null);
  useEffect(() => {
    pathRef.current?.scrollTo({ x: Math.max(0, stepIndex * PATH_STEP - 70), animated: true });
  }, [stepIndex]);

  function goToStep(target: { id: number; status: string }) {
    if (target.status === 'locked') {
      Vibration.vibrate(25);
      return;
    }
    setShowComplete(false);
    setCurrentStepId(target.id);
  }

  function goToOverview() {
    if (router.canGoBack()) router.back();
    else router.replace(`/(student)/quest/${progressId}/overview` as any);
  }

  function handleBack() {
    if (prevStep) setCurrentStepId(prevStep.id);
    else goToOverview();
  }

  function handleProceed() {
    if (!step || step.status !== 'completed') return;
    if (nextStep) setCurrentStepId(nextStep.id);
    else setShowComplete(true);
  }

  function updateProgress(next: QuestProgressDetail | null) {
    progressRef.current = next;
    setProgress(next);
  }

  function handleToggle(itemId: number) {
    const current = progressRef.current;
    const curStep = current?.steps.find((st) => st.id === currentStepId);
    if (!current || !curStep || curStep.status !== 'available') return;
    const item = curStep.checklist_items.find((i) => i.id === itemId);
    if (!item) return;
    const next = !item.is_checked;
    const stepId = curStep.id;
    Vibration.vibrate(next ? 14 : 8);

    // 1. Show the new state instantly
    updateProgress({
      ...current,
      steps: current.steps.map((st) =>
        st.id !== stepId
          ? st
          : { ...st, checklist_items: st.checklist_items.map((i) => (i.id === itemId ? { ...i, is_checked: next } : i)) }
      ),
    });
    setSavingIds((ids) => (ids.includes(itemId) ? ids : [...ids, itemId]));
    pendingSaves.current += 1;

    // 2. Save in the background, in tap order
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        const fresh = await toggleChecklistItem(progressId, stepId, itemId, next);
        // Only take the server's copy once the LAST pending save has finished, so it can't
        // undo taps that were made while this one was on its way.
        if (pendingSaves.current === 1 && !saveFailed.current) updateProgress(fresh);
      } catch (e: any) {
        saveFailed.current = true;
        Alert.alert('Error', e?.response?.data?.detail || 'Could not save that. Please try again.');
      } finally {
        pendingSaves.current -= 1;
        setSavingIds((ids) => ids.filter((x) => x !== itemId));
        if (pendingSaves.current === 0 && saveFailed.current) {
          saveFailed.current = false;
          await load(); // put the screen back in line with what the server has
        }
      }
    });
  }

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <BlockLoader />
      </View>
    );
  }

  if (!progress || !step) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error || 'Step not found.'}</Text>
        <TouchableOpacity style={styles.backPill} onPress={goToOverview}>
          <Text style={styles.backPillText}>Back to Overview</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isLocked = step.status === 'locked';
  const isCompleted = step.status === 'completed';
  const total = step.checklist_items.length;
  const checkedCount = step.checklist_items.filter((i) => i.is_checked).length;
  const percentTasks = total > 0 ? Math.round((checkedCount / total) * 100) : isCompleted ? 100 : 0;

  const showRewards = isCompleted && (progress.points_earned > 0 || progress.badge_earned);

  return (
    <View style={styles.screen}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
        <Defs>
          <LinearGradient id="stepBg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={BG_GRADIENT[0]} />
            <Stop offset="0.5" stopColor={BG_GRADIENT[1]} />
            <Stop offset="1" stopColor={BG_GRADIENT[2]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#stepBg)" />
      </Svg>

      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <View style={styles.hud}>
          <View style={styles.hudTop}>
            <TouchableOpacity
              onPress={goToOverview}
              style={styles.hudBack}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Back to quest overview"
            >
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </TouchableOpacity>
            <View style={styles.hudIcon}>
              <Ionicons name="restaurant" size={22} color="#fff" />
            </View>
            <View style={styles.hudTitleCol}>
              <Text maxFontSizeMultiplier={1.2} style={styles.questTitle} numberOfLines={1}>{progress.quest_title}</Text>
              <View style={styles.modePill}>
                <Ionicons name={progress.quest_mode === 'group' ? 'people' : 'person'} size={11} color={GOLD} />
                <Text maxFontSizeMultiplier={1.2} style={styles.modeText}>{progress.quest_mode === 'group' ? 'Group Quest' : 'Solo Quest'}</Text>
              </View>
            </View>
            <View style={styles.xpBox}>
              <Text maxFontSizeMultiplier={1.2} style={styles.xpValue}>{progress.percent_complete}%</Text>
              <Text maxFontSizeMultiplier={1.2} style={styles.xpLabel}>QUEST</Text>
            </View>
          </View>
          <AnimatedBar percent={progress.percent_complete} trackStyle={styles.progressTrack} fillStyle={styles.progressFill} />

          {steps.length > 1 && (
            <ScrollView ref={pathRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.path}>
              {steps.map((st, i) => {
                const current = st.id === currentStepId;
                const done = st.status === 'completed';
                const locked = st.status === 'locked';
                return (
                  <React.Fragment key={st.id}>
                    {i > 0 && <View style={[styles.pathLine, steps[i - 1].status === 'completed' && styles.pathLineDone]} />}
                    <TouchableOpacity
                      onPress={() => goToStep(st)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Step ${st.step_order}${done ? ', cleared' : locked ? ', locked' : ''}`}
                      style={[
                        styles.node,
                        done && styles.nodeDone,
                        locked && styles.nodeLocked,
                        !done && !locked && styles.nodeOpen,
                        current && styles.nodeCurrent,
                      ]}
                    >
                      {done ? (
                        <Ionicons name="checkmark" size={16} color="#3A2B1A" />
                      ) : locked ? (
                        <Ionicons name="lock-closed" size={12} color="rgba(255,255,255,0.65)" />
                      ) : (
                        <Text style={styles.nodeText}>{st.step_order}</Text>
                      )}
                    </TouchableOpacity>
                  </React.Fragment>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, compact && { padding: 12, paddingTop: 20 }, { paddingBottom: insets.bottom + 28 }]} showsVerticalScrollIndicator={false}>
        {showComplete ? (
          // All steps done: submission card (leader) or waiting message (others)
          <View>
            <SubmitOutputCard progress={progress} />
            <TouchableOpacity style={styles.overviewButton} onPress={goToOverview}>
              <Text style={styles.overviewButtonText}>Back to Overview</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <PageTurn pageKey={step.id}>
            <View style={styles.pageWrap}>
              {/* binder rings */}
              <View style={styles.rings} pointerEvents="none">
                {[0, 1, 2, 3, 4, 5].map((n) => <View key={n} style={styles.ring} />)}
              </View>

              <View style={[styles.page, compact && { paddingHorizontal: 14 }, isLocked && { opacity: 0.92 }]}>
                {/* bookmark ribbon */}
                <View style={[styles.bookmark, isCompleted && { backgroundColor: DARK_GREEN }]} pointerEvents="none">
                  <Text style={styles.bookmarkNum} maxFontSizeMultiplier={1.1}>{step.step_order}</Text>
                  <Text style={styles.bookmarkOf} maxFontSizeMultiplier={1.1} numberOfLines={1}>of {steps.length}</Text>
                  <View style={styles.bookmarkNotch} />
                </View>

                <Text style={styles.pageKicker} maxFontSizeMultiplier={1.2}>
                  {isLocked ? 'LOCKED PAGE' : isCompleted ? 'PREPARED & DONE' : `RECIPE CARD · STEP ${step.step_order}`}
                </Text>

                <View style={styles.titleRow}>
                  <Text style={[styles.stepTitle, compact && { fontSize: 21, lineHeight: 26 }]} maxFontSizeMultiplier={1.25}>{step.title}</Text>
                </View>
                {isCompleted && (
                  <Pop style={styles.stamp}>
                    <DoneCheck size={compact ? 34 : 42} />
                  </Pop>
                )}

                <View style={styles.divider} />

                {!!step.instruction && (
                  <View style={styles.section}>
                    <View style={styles.sectionHead}>
                      <Ionicons name="restaurant-outline" size={14} color={ORANGE} />
                      <Text style={styles.sectionLabel}>Method</Text>
                    </View>
                    <Text style={styles.method}>{step.instruction}</Text>
                  </View>
                )}

                {isLocked ? (
                  <View style={styles.lockedBox}>
                    <Ionicons name="lock-closed" size={18} color="#6B7280" />
                    <Text style={styles.lockedText}>
                      {prevStep ? `Finish Step ${prevStep.step_order} to unlock this page.` : 'This page is locked.'}
                    </Text>
                  </View>
                ) : (
                  total > 0 && (
                    <View style={styles.section} {...target('step-checklist')}>
                      <View style={styles.sectionHead}>
                        <Ionicons name="list-outline" size={15} color={ORANGE} />
                        <Text style={styles.sectionLabel}>Check off as you go</Text>
                        <Text style={[styles.count, checkedCount === total && { color: DARK_GREEN }]}>{checkedCount} / {total}</Text>
                      </View>
                      <AnimatedBar percent={percentTasks} trackStyle={styles.taskTrack} fillStyle={styles.taskFill} delay={100} duration={500} />

                      <View style={styles.taskList}>
                        {step.checklist_items.map((item, idx) => (
                          <PressableScale
                            key={item.id}
                            onPress={() => handleToggle(item.id)}
                            disabled={isCompleted}
                            scaleTo={0.98}
                            style={[styles.taskRow, idx === total - 1 && { borderBottomWidth: 0 }]}
                          >
                            <View style={[styles.taskBox, item.is_checked && styles.taskBoxDone]}>
                              {item.is_checked && (
                                <Pop><Ionicons name="checkmark" size={24} color={DARK_GREEN} style={styles.tick} /></Pop>
                              )}
                            </View>
                            <Text style={[styles.taskText, item.is_checked && styles.taskTextDone]}>{item.checklist_text}</Text>
                            {savingIds.includes(item.id) && <ActivityIndicator size="small" color={ORANGE} />}
                          </PressableScale>
                        ))}
                      </View>
                    </View>
                  )
                )}

                {showRewards && (
                  <View style={styles.lootRow}>
                    <Text style={styles.lootLabel}>Rewards earned</Text>
                    <View style={styles.lootChips}>
                      {progress.badge_earned && (
                        <View style={[styles.lootChip, { backgroundColor: GOLD }]}>
                          <Ionicons name="ribbon" size={14} color="#3A2B1A" />
                          <Text style={styles.lootText}>Badge</Text>
                        </View>
                      )}
                      <View style={[styles.lootChip, { backgroundColor: GREEN }]}>
                        <Ionicons name="star" size={14} color="#fff" />
                        <Text style={[styles.lootText, { color: '#fff' }]}>+{progress.points_earned} pts</Text>
                      </View>
                    </View>
                  </View>
                )}

                {/* page actions */}
                <View style={styles.actionsRow}>
                  <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.8}>
                    <Ionicons name="chevron-back" size={16} color={INK} />
                    {!compact && (
                      <Text style={styles.backBtnText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                        {prevStep ? `Step ${prevStep.step_order}` : 'Overview'}
                      </Text>
                    )}
                  </TouchableOpacity>

                  <View style={{ flex: 1 }} {...target('step-proceed')}>
                    <Nudge active={isCompleted}>
                      <TouchableOpacity
                        style={[styles.proceedButton, !isCompleted && styles.proceedButtonDisabled]}
                        onPress={handleProceed}
                        disabled={!isCompleted}
                        activeOpacity={0.85}
                      >
                        {!isCompleted && <Ionicons name="lock-closed" size={15} color="#fff" />}
                        <Text style={[styles.proceedButtonText, compact && { fontSize: 14 }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                          {isCompleted ? (nextStep ? 'Turn the page' : 'Complete quest') : 'Finish tasks'}
                        </Text>
                        {isCompleted && <Ionicons name={nextStep ? 'arrow-forward' : 'trophy'} size={16} color="#fff" />}
                      </TouchableOpacity>
                    </Nudge>
                  </View>
                </View>
              </View>
            </View>
          </PageTurn>
        )}
      </ScrollView>

      <Confetti active={celebrate} onDone={() => setCelebrate(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG_GRADIENT[1] },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: BG_GRADIENT[1], padding: 24 },
  errorText: { color: '#B3261E', marginBottom: 16, textAlign: 'center' },
  backPill: { backgroundColor: BROWN, borderRadius: 20, paddingHorizontal: 20, paddingVertical: 10 },
  backPillText: { color: '#fff', fontWeight: '700' },

  // header HUD
  hud: { backgroundColor: CARD_BROWN, borderRadius: 20, padding: 12, borderWidth: 1.5, borderColor: 'rgba(255, 216, 77, 0.3)', borderBottomWidth: 4, borderBottomColor: 'rgba(0,0,0,0.35)' },
  topBar: { paddingHorizontal: 12, paddingBottom: 4, width: '100%', maxWidth: 620, alignSelf: 'center' },
  hudBack: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  hudTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  hudIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: activeTheme === 'school' ? '#2F6FD0' : '#8a5a3a', alignItems: 'center', justifyContent: 'center' },
  hudTitleCol: { flex: 1, minWidth: 0 },
  questTitle: { color: '#fff', fontSize: 15, fontWeight: '900' },
  modePill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 3, backgroundColor: 'rgba(0,0,0,0.26)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  modeText: { color: '#FDF3D6', fontSize: 10, fontWeight: '800' },
  xpBox: { alignItems: 'center', minWidth: 48 },
  xpValue: { color: GOLD, fontSize: 18, fontWeight: '900' },
  xpLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  progressTrack: { height: 8, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 8, backgroundColor: GOLD, borderRadius: 4 },

  path: { alignItems: 'center', paddingTop: 12, paddingBottom: 2, paddingHorizontal: 2 },
  pathLine: { width: LINE, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)' },
  pathLineDone: { backgroundColor: GOLD },
  node: { width: NODE, height: NODE, borderRadius: NODE / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  nodeDone: { backgroundColor: GOLD, borderColor: GOLD },
  nodeOpen: { backgroundColor: '#fff', borderColor: '#fff' },
  nodeLocked: { backgroundColor: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.25)' },
  nodeCurrent: { borderColor: ORANGE, borderWidth: 3, transform: [{ scale: 1.18 }] },
  nodeText: { fontSize: 13, fontWeight: '900', color: '#3A2B1A' },

  scrollContent: { padding: 20, paddingTop: 26, paddingBottom: 28, width: '100%', maxWidth: 620, alignSelf: 'center' },

  // the recipe page
  pageWrap: { paddingTop: 10 },
  rings: { position: 'absolute', top: 0, left: 26, right: 26, zIndex: 6, flexDirection: 'row', justifyContent: 'space-between' },
  ring: { width: 12, height: 22, borderRadius: 6, backgroundColor: '#C9CED6', borderWidth: 2, borderColor: '#8E95A0' },
  page: {
    backgroundColor: PAPER, borderRadius: 14, borderWidth: 1.5, borderColor: PAPER_EDGE, borderBottomWidth: 5,
    paddingHorizontal: 18, paddingTop: 30, paddingBottom: 18,
    shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.22, shadowRadius: 12, elevation: 6,
  },
  bookmark: {
    position: 'absolute', top: 0, right: 18, width: 40, height: 62, backgroundColor: ORANGE, alignItems: 'center', paddingTop: 7,
    borderBottomLeftRadius: 2, borderBottomRightRadius: 2, overflow: 'hidden',
  },
  bookmarkNum: { color: '#fff', fontSize: 18, fontWeight: '900', fontFamily: SERIF, lineHeight: 20 },
  bookmarkOf: { color: 'rgba(255,255,255,0.85)', fontSize: 9, fontWeight: '800' },
  bookmarkNotch: { position: 'absolute', bottom: -10, width: 20, height: 20, backgroundColor: PAPER, transform: [{ rotate: '45deg' }] },
  pageKicker: { fontSize: 10, fontWeight: '900', color: INK_SOFT, letterSpacing: 1.3, paddingRight: 52 },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6, paddingRight: 52 },
  stepTitle: { flex: 1, fontSize: 24, lineHeight: 29, fontWeight: '700', fontStyle: 'italic', fontFamily: SERIF, color: INK },
  stamp: { alignSelf: 'flex-start', marginTop: 8, marginLeft: 2, transform: [{ rotate: '-6deg' }] },
  divider: { marginVertical: 14, borderBottomWidth: 1.5, borderStyle: 'dashed', borderColor: RULE },

  section: { marginBottom: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  sectionLabel: { flex: 1, fontSize: 13, fontWeight: '800', color: INK, fontFamily: SERIF, fontStyle: 'italic' },
  count: { fontSize: 12, fontWeight: '900', color: INK_SOFT },
  method: { fontSize: 14, lineHeight: 22, color: INK, fontFamily: SERIF },

  taskTrack: { height: 6, backgroundColor: '#EADFC2', borderRadius: 3, overflow: 'hidden' },
  taskFill: { height: 6, backgroundColor: GREEN, borderRadius: 3 },
  taskList: { marginTop: 6 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1.5, borderStyle: 'dashed', borderColor: RULE },
  taskBox: { width: 28, height: 28, borderRadius: 6, borderWidth: 2, borderColor: INK_SOFT, backgroundColor: '#FFFDF4', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  taskBoxDone: { borderColor: DARK_GREEN },
  tick: { transform: [{ rotate: '-8deg' }], marginTop: -2 },
  taskText: { flex: 1, fontSize: 15, lineHeight: 21, color: INK, fontFamily: SERIF },
  taskTextDone: { color: INK_SOFT, textDecorationLine: 'line-through', textDecorationColor: DARK_GREEN },

  lockedBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EFE9D8', borderRadius: 12, padding: 14, marginBottom: 6 },
  lockedText: { flex: 1, fontSize: 13, color: '#6B7280', fontWeight: '600' },

  lootRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  lootLabel: { fontSize: 13, fontWeight: '800', color: INK, fontFamily: SERIF, fontStyle: 'italic', flexShrink: 0 },
  lootChips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  lootChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  lootText: { fontSize: 12, fontWeight: '900', color: '#3A2B1A' },

  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  backBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: '#F1E7CC', borderRadius: 12, paddingHorizontal: 12, height: 48,
    borderBottomWidth: 3, borderBottomColor: 'rgba(92, 44, 22, 0.18)', maxWidth: 120, minWidth: 44, justifyContent: 'center',
  },
  backBtnText: { fontSize: 13, fontWeight: '800', color: INK, flexShrink: 1 },
  proceedButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 12, backgroundColor: GREEN,
    borderBottomWidth: 4, borderBottomColor: DARK_GREEN, paddingHorizontal: 14,
  },
  proceedButtonDisabled: { backgroundColor: '#B8BEC7', borderBottomColor: '#8E95A0' },
  proceedButtonText: { color: '#fff', fontSize: 15, fontWeight: '900', flexShrink: 1 },

  overviewButton: { alignSelf: 'center', marginTop: 14, backgroundColor: BROWN, borderRadius: 20, paddingHorizontal: 22, paddingVertical: 10 },
  overviewButtonText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});