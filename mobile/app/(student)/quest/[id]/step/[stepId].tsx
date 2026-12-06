// mobile/app/(student)/quest/[id]/step/[stepId].tsx
// Step checklist in the café style (StepChecklist canvas, kept minimal):
//   - fixed café picture under a dark dim
//   - top: back button, quest type + quest title, quest % ; a row of step dots (done / open / locked, current ringed)
//   - one paper card per step: STEP n OF N, title, method, CHECKLIST with n/t, tick rows, Back + Next
//   - after the last step: the final-output chalkboard (SubmitOutputCard) + "Back to the steps"
// Ticks change instantly and are saved one after another in the background (fast taps are never lost).
// Sizes scale with the phone width; all motion runs on the native driver.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, Image, Pressable, ActivityIndicator, StyleSheet, Alert, Animated, Easing, Vibration, Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getProgressDetail, toggleChecklistItem } from '../../../../../src/api/assignments';
import { QuestProgressDetail, ProgressStep } from '../../../../../src/types/assignments';
import SubmitOutputCard from '../../../../../src/components/SubmitOutputCard';
import { useCoachTarget, useScreenTour } from '../../../../../src/components/CoachTour';
import { Pop, PressableScale, Confetti, motionReduced } from '../../../../../src/components/Motion';
import CafeLoader, { CAFE_BG } from '../../../../../src/components/CafeLoader';
import StepPoints, { stepPointsFor } from '../../../../../src/components/StepPoints';
import { COLORS, FONT } from '../../../../../src/theme/theme';

const MAX_CONTENT_W = 560;

function modeLabel(mode: string) {
  const m = (mode || '').toLowerCase();
  if (m.includes('group')) return 'GROUP QUEST';
  if (m.includes('solo') || m.includes('individual')) return 'SOLO QUEST';
  return m ? `${m.toUpperCase()} QUEST` : 'QUEST';
}

/** Gentle "tap me" pulse for the button that is ready. */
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
    const t = setTimeout(() => loop.start(), 500);
    return () => { clearTimeout(t); loop.stop(); };
  }, [active, v]);
  return <Animated.View style={{ transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }] }}>{children}</Animated.View>;
}

/** Slides the new card in when the page changes (forward from the right, back from the left). */
function PageTurn({ pageKey, dir, children }: { pageKey: string; dir: number; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (motionReduced()) { v.setValue(1); return; }
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [pageKey, v]);
  return (
    <Animated.View
      style={{
        opacity: v,
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [28 * dir, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** Ticks a box: green fill grows in, check pops. */
function TickBox({ on, size }: { on: boolean; size: number }) {
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    if (motionReduced()) { v.setValue(on ? 1 : 0); return; }
    Animated.spring(v, { toValue: on ? 1 : 0, useNativeDriver: true, speed: 26, bounciness: on ? 9 : 0 }).start();
  }, [on, v]);
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: Math.round(size / 4) }, on && { borderColor: COLORS.green }]}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: COLORS.green, borderRadius: Math.round(size / 4) - 2, opacity: v, transform: [{ scale: v }] }]}
      />
      {on ? <Pop><Ionicons name="checkmark" size={Math.round(size * 0.66)} color={COLORS.paper} /></Pop> : null}
    </View>
  );
}

export default function QuestStepScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.22));
  const s = (v: number) => Math.round(v * k);
  const pad = s(16);

  const target = useCoachTarget();
  useScreenTour('student-step');
  const { id, stepId } = useLocalSearchParams<{ id: string; stepId: string }>();
  const progressId = Number(id);

  const [progress, setProgress] = useState<QuestProgressDetail | null>(null);
  const [currentStepId, setCurrentStepId] = useState(Number(stepId));
  const [showComplete, setShowComplete] = useState(false);
  const [dir, setDir] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  // Checklist taps: the box changes right away and the saves go to the server one after another
  const [savingIds, setSavingIds] = useState<number[]>([]);
  const progressRef = useRef<QuestProgressDetail | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingSaves = useRef(0);
  const saveFailed = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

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
    }, [load]),
  );

  const steps = progress?.steps ?? [];
  const stepIndex = steps.findIndex((st) => st.id === currentStepId);
  const step = stepIndex >= 0 ? steps[stepIndex] : null;
  const prevStep = stepIndex > 0 ? steps[stepIndex - 1] : null;
  const nextStep = stepIndex >= 0 && stepIndex < steps.length - 1 ? steps[stepIndex + 1] : null;

  // Confetti the moment THIS step turns completed (not when just viewing a finished one)
  const [celebrate, setCelebrate] = useState(false);
  const lastStep = useRef<{ id: number; status: string } | null>(null);
  useEffect(() => {
    if (!step) return;
    const prev = lastStep.current;
    if (prev && prev.id === step.id && prev.status === 'available' && step.status === 'completed') {
      setCelebrate(true);
      Vibration.vibrate([0, 30, 70, 30]);
    }
    lastStep.current = { id: step.id, status: step.status };
  }, [step?.id, step?.status]);

  // keep the current dot visible when there are many steps
  const dotsRef = useRef<ScrollView>(null);
  const DOT = Math.max(36, s(36));
  const DOT_LINE = s(22);
  useEffect(() => {
    if (stepIndex < 0) return;
    dotsRef.current?.scrollTo({ x: Math.max(0, stepIndex * (DOT + DOT_LINE) - contentW / 3), animated: true });
  }, [stepIndex, DOT, DOT_LINE, contentW]);

  function goTo(next: ProgressStep) {
    if (next.status === 'locked') { Vibration.vibrate(25); return; }
    setDir(stepIndex >= 0 && steps.findIndex((st) => st.id === next.id) < stepIndex ? -1 : 1);
    setShowComplete(false);
    setCurrentStepId(next.id);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  function goToOverview() {
    if (router.canGoBack()) router.back();
    else router.replace(`/(student)/quest/${progressId}/overview` as any);
  }

  function handleBack() {
    if (prevStep) goTo(prevStep);
    else goToOverview();
  }

  function handleNext() {
    if (!step || step.status !== 'completed') return;
    if (nextStep) goTo(nextStep);
    else {
      setDir(1);
      setShowComplete(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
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
    const sid = curStep.id;
    Vibration.vibrate(next ? 14 : 8);

    // 1. Show the new state instantly
    updateProgress({
      ...current,
      steps: current.steps.map((st) =>
        st.id !== sid ? st : { ...st, checklist_items: st.checklist_items.map((i) => (i.id === itemId ? { ...i, is_checked: next } : i)) },
      ),
    });
    setSavingIds((ids) => (ids.includes(itemId) ? ids : [...ids, itemId]));
    pendingSaves.current += 1;

    // 2. Save in the background, in tap order
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        const fresh = await toggleChecklistItem(progressId, sid, itemId, next);
        // Only take the server's copy once the LAST pending save has finished
        if (pendingSaves.current === 1 && !saveFailed.current) updateProgress(fresh);
      } catch (e: any) {
        saveFailed.current = true;
        Alert.alert('Could not save', e?.response?.data?.detail || 'Please try again.');
      } finally {
        pendingSaves.current -= 1;
        setSavingIds((ids) => ids.filter((x) => x !== itemId));
        if (pendingSaves.current === 0 && saveFailed.current) {
          saveFailed.current = false;
          await load();
        }
      }
    });
  }

  // fixed café background
  const background = (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image source={CAFE_BG} resizeMode="cover" style={{ width: winW, height: winH }} fadeDuration={0} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(36,22,14,0.74)' }]} />
    </View>
  );

  if (isLoading) return <CafeLoader />;

  if (!progress || !step) {
    return (
      <View style={[styles.screen, styles.centered, { padding: s(24) }]}>
        {background}
        <View style={[styles.card, { padding: s(20), alignItems: 'center', gap: s(14), width: contentW - pad * 2 }]}>
          <Ionicons name="alert-circle-outline" size={s(34)} color={COLORS.red} />
          <Text style={[styles.method, { fontSize: s(15), textAlign: 'center' }]}>{error || 'Step not found.'}</Text>
          <PressableScale onPress={goToOverview} style={[styles.btn, styles.btnGreen, { minHeight: s(48), paddingHorizontal: s(22) }]}>
            <Text style={[styles.btnText, { fontSize: s(15), color: COLORS.paper }]}>Back to overview</Text>
          </PressableScale>
        </View>
      </View>
    );
  }

  const ptsInfo = stepPointsFor(steps)[step.id];
  const isLocked = step.status === 'locked';
  const isDone = step.status === 'completed';
  const total = step.checklist_items.length;
  const checked = step.checklist_items.filter((i) => i.is_checked).length;
  const pct = Math.max(0, Math.min(100, Math.round(progress.percent_complete)));
  const manyDots = steps.length * DOT + (steps.length - 1) * DOT_LINE > contentW - pad * 2;

  const dots = steps.map((st, i) => {
    const done = st.status === 'completed';
    const locked = st.status === 'locked';
    const cur = !showComplete && st.id === currentStepId;
    return (
      <React.Fragment key={st.id}>
        {i > 0 ? (
          <View
            style={[
              styles.dotLine,
              manyDots ? { width: DOT_LINE } : { flex: 1 },
              { backgroundColor: locked ? 'rgba(246,233,210,0.25)' : '#5FB07F' },
            ]}
          />
        ) : null}
        <Pressable
          onPress={() => goTo(st)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityState={{ disabled: locked, selected: cur }}
          accessibilityLabel={`Step ${st.step_order}: ${st.title}${locked ? ', locked' : done ? ', done' : ''}`}
          style={[
            styles.dot,
            { width: DOT, height: DOT, borderRadius: DOT / 2 },
            done ? styles.dotDone : locked ? styles.dotLocked : styles.dotOpen,
            cur && styles.dotCurrent,
          ]}
        >
          {done ? (
            <Ionicons name="checkmark" size={s(16)} color="#173D27" />
          ) : locked ? (
            <Ionicons name="lock-closed" size={s(13)} color="rgba(246,233,210,0.5)" />
          ) : (
            <Text style={[styles.dotNum, { fontSize: s(14) }]}>{st.step_order}</Text>
          )}
        </Pressable>
      </React.Fragment>
    );
  });

  return (
    <View style={styles.screen}>
      {background}

      {/* ---------- header ---------- */}
      <View style={{ paddingTop: insets.top + s(8), alignItems: 'center' }}>
        <View style={{ width: contentW, paddingHorizontal: pad }}>
          <View style={[styles.row, { gap: s(12) }]}>
            <PressableScale
              onPress={goToOverview}
              scaleTo={0.9}
              style={[styles.backBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)), borderRadius: Math.max(22, s(22)) }]}
              accessibilityRole="button"
              accessibilityLabel="Back to quest overview"
            >
              <Ionicons name="chevron-back" size={s(22)} color={COLORS.ink} />
            </PressableScale>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.kicker, { fontSize: s(11), color: COLORS.goldLight }]} numberOfLines={1}>{modeLabel(progress.quest_mode)}</Text>
              <Text style={[styles.questTitle, { fontSize: s(22), lineHeight: s(27) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {progress.quest_title}
              </Text>
            </View>
            <Text style={[styles.pct, { fontSize: s(16) }]}>{pct}%</Text>
          </View>

          {steps.length > 1 ? (
            manyDots ? (
              <ScrollView
                ref={dotsRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginTop: s(16), marginHorizontal: -pad }}
                contentContainerStyle={[styles.row, { paddingHorizontal: pad, paddingVertical: 6 }]}
              >
                {dots}
              </ScrollView>
            ) : (
              <View style={[styles.row, { marginTop: s(16), paddingVertical: 6 }]}>{dots}</View>
            )
          ) : null}
        </View>
      </View>

      {/* ---------- page ---------- */}
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ alignItems: 'center', paddingTop: s(14), paddingBottom: insets.bottom + s(32) }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: contentW, paddingHorizontal: pad }}>
          {showComplete ? (
            <PageTurn pageKey="end" dir={1}>
              <SubmitOutputCard progress={progress} />
              <Pressable
                onPress={() => { setDir(-1); setShowComplete(false); }}
                style={[styles.linkBtn, { minHeight: 44, marginTop: s(10) }]}
                accessibilityRole="button"
              >
                <Ionicons name="arrow-back" size={s(15)} color={COLORS.goldLight} />
                <Text style={[styles.linkText, { fontSize: s(14) }]}>Back to the steps</Text>
              </Pressable>
            </PageTurn>
          ) : (
            <PageTurn pageKey={`step-${step.id}`} dir={dir}>
              <View style={[styles.card, { padding: s(18), paddingTop: s(20) }]}>
                <View style={[styles.row, { justifyContent: 'space-between', gap: 8 }]}>
                  <Text style={[styles.kicker, { fontSize: s(12), color: isLocked ? COLORS.faint : COLORS.redLabel }]}>
                    STEP {step.step_order} OF {steps.length}
                  </Text>
                  {isDone ? (
                    <Pop>
                      <View style={styles.stamp}><Text style={[styles.stampText, { fontSize: s(11) }]}>DONE</Text></View>
                    </Pop>
                  ) : null}
                </View>
                {/* what this step is worth (pops when it turns into earned points) */}
                {ptsInfo && (ptsInfo.pts > 0 || ptsInfo.badge) ? (
                  <Pop key={`pts-${step.id}-${ptsInfo.state}`} style={{ alignSelf: 'flex-start', marginTop: s(8) }}>
                    <StepPoints info={ptsInfo} size={s(12)} />
                  </Pop>
                ) : null}
                <Text style={[styles.stepTitle, { fontSize: s(26), lineHeight: s(31), marginTop: s(4) }, isLocked && { color: COLORS.muted }]}>
                  {step.title}
                </Text>
                {step.instruction ? (
                  <Text style={[styles.method, { fontSize: s(15), lineHeight: s(22), marginTop: s(10) }]}>{step.instruction}</Text>
                ) : null}

                {isLocked ? (
                  <View style={[styles.locked, { padding: s(14), marginTop: s(16), gap: s(10) }]}>
                    <Ionicons name="lock-closed" size={s(18)} color={COLORS.faint} />
                    <Text style={[styles.lockedText, { fontSize: s(14) }]}>
                      {prevStep ? `Finish Step ${prevStep.step_order} to unlock this step.` : 'This step is locked.'}
                    </Text>
                  </View>
                ) : total > 0 ? (
                  <View style={{ marginTop: s(16) }} {...target('step-checklist')}>
                    <View style={[styles.row, { justifyContent: 'space-between', marginBottom: s(6) }]}>
                      <Text style={[styles.kicker, { fontSize: s(12), color: COLORS.label }]}>CHECKLIST</Text>
                      <Text style={[styles.count, { fontSize: s(13), color: checked === total ? COLORS.greenText : '#8A5A10' }]}>{checked}/{total}</Text>
                    </View>
                    {step.checklist_items.map((item) => (
                      <Pressable
                        key={item.id}
                        onPress={() => handleToggle(item.id)}
                        disabled={isDone}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: item.is_checked, disabled: isDone }}
                        style={({ pressed }) => [
                          styles.item,
                          { minHeight: Math.max(50, s(50)), gap: s(12), paddingVertical: s(6) },
                          pressed && !isDone && { opacity: 0.7 },
                        ]}
                      >
                        <TickBox on={item.is_checked} size={s(24)} />
                        <Text style={[styles.itemText, { fontSize: s(15), lineHeight: s(21) }, item.is_checked && styles.itemTextOn]}>
                          {item.checklist_text}
                        </Text>
                        {savingIds.includes(item.id) ? <ActivityIndicator size="small" color={COLORS.faint} /> : null}
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                {/* actions */}
                <View style={[styles.row, { gap: s(10), marginTop: s(18) }]}>
                  <PressableScale
                    onPress={handleBack}
                    containerStyle={{ flex: 1 }}
                    style={[styles.btn, styles.btnOutline, { minHeight: Math.max(48, s(50)) }]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.btnText, { fontSize: s(15), color: COLORS.ink }]} numberOfLines={1}>{prevStep ? 'Back' : 'Overview'}</Text>
                  </PressableScale>
                  <View style={{ flex: 1.6 }} {...target('step-proceed')}>
                    <Nudge active={isDone}>
                      <PressableScale
                        onPress={handleNext}
                        disabled={!isDone}
                        scaleTo={isDone ? 0.96 : 1}
                        style={[styles.btn, isDone ? styles.btnGreen : styles.btnOff, { minHeight: Math.max(48, s(50)) }]}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !isDone }}
                      >
                        <Text
                          style={[styles.btnText, { fontSize: s(15), color: isDone ? COLORS.paper : COLORS.label }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                        >
                          {isLocked ? 'Locked' : !isDone ? 'Tick all to continue' : nextStep ? 'Next step' : 'Finish'}
                        </Text>
                        {isDone ? <Ionicons name={nextStep ? 'arrow-forward' : 'flag'} size={s(16)} color={COLORS.paper} /> : null}
                      </PressableScale>
                    </Nudge>
                  </View>
                </View>
              </View>
            </PageTurn>
          )}
        </View>
      </ScrollView>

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
  screen: { flex: 1, backgroundColor: COLORS.woodDark },
  centered: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },

  backBtn: { backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', ...shadow(0.3, 4, 2, 4) },
  kicker: { fontFamily: FONT.heavy, letterSpacing: 1.4, includeFontPadding: false },
  questTitle: { fontFamily: FONT.display, color: COLORS.paper },
  pct: { fontFamily: FONT.heavy, color: COLORS.goldLight },

  dotLine: { height: 3, borderRadius: 2 },
  dot: { alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: '#5FB07F' },
  dotOpen: { backgroundColor: COLORS.goldLight },
  dotLocked: { borderWidth: 2, borderColor: 'rgba(246,233,210,0.3)' },
  dotCurrent: { borderWidth: 3, borderColor: COLORS.paper, transform: [{ scale: 1.08 }] },
  dotNum: { fontFamily: FONT.heavy, color: COLORS.ink, includeFontPadding: false },

  card: { backgroundColor: COLORS.paper, borderRadius: 6, ...shadow(0.45, 14, 10, 10) },
  stamp: { borderWidth: 2, borderColor: COLORS.greenText, borderRadius: 4, paddingHorizontal: 6, transform: [{ rotate: '-4deg' }] },
  stampText: { fontFamily: FONT.heavy, letterSpacing: 1.2, color: COLORS.greenText, includeFontPadding: false },
  stepTitle: { fontFamily: FONT.display, color: COLORS.ink },
  method: { fontFamily: FONT.body, color: COLORS.body },
  count: { fontFamily: FONT.heavy },

  item: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: COLORS.disabled },
  box: { borderWidth: 2, borderColor: COLORS.faint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  itemText: { flex: 1, fontFamily: FONT.bold, color: COLORS.ink },
  itemTextOn: { color: COLORS.faint, textDecorationLine: 'line-through' },

  locked: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, backgroundColor: COLORS.paperInset },
  lockedText: { flex: 1, fontFamily: FONT.bold, color: COLORS.muted },


  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 12 },
  btnText: { fontFamily: FONT.heavy, includeFontPadding: false, flexShrink: 1 },
  btnOutline: { borderWidth: 2, borderColor: COLORS.dash },
  btnGreen: { backgroundColor: COLORS.green, borderBottomWidth: 4, borderBottomColor: COLORS.greenDark },
  btnOff: { backgroundColor: COLORS.disabled },

  linkBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'center', paddingHorizontal: 12 },
  linkText: { fontFamily: FONT.heavy, color: COLORS.goldLight },
});