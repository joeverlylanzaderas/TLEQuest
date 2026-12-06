// mobile/src/components/CoachTour.tsx
// The guided tour (teacher and student): a dimmed screen with ONE part lit up and a card that explains it.
//
//   <CoachProvider role="teacher">  wrap a role's area once (app/(teacher)/_layout.tsx, app/(student)/_layout.tsx)
//   const target = useCoachTarget();   in a screen:  <View {...target('review-tabs')}> ... </View>
//   useScreenTour('teacher-review');  (student: 'student-quests', ...)   in a screen: shows that screen's tip the first time it opens
//   <GuidedTourRow />          Settings/Profile rows: replay the tour / show the tips again
//
// Every tour can be skipped. If a lit-up part cannot be found (for example an empty list),
// the card is simply shown in the middle of the screen, so the tour never gets stuck.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet, BackHandler, Animated, Easing, Image, Platform, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { T, COLORS, FONT } from '../theme/theme';
import { MATEO } from './MateoPoses';
import { hasSeenGuide } from '../utils/guideSeen';
import { hasSeenTour, markTourSeen, resetTours, tipsAreOff, setTipsOff } from '../utils/coachSeen';
import { COACH_TOURS, MAIN_TOUR_IDS, TIPS_COVERED_BY_MAIN_TOUR, tourIdsFor, CoachRole, CoachStep } from './CoachContent';

const BROWN = T('#5C2C16');
const MUTED = T('#8A6A2A');
const GOLD = T('#F5B921');
const LINE = T('#EADEC9');
const DIM = 'rgba(20,12,8,0.74)';
const PAD = 6; // breathing room around the lit-up part

interface Rect { x: number; y: number; w: number; h: number }
interface Scroller { scrollBy: (dy: number) => void }

interface CoachApi {
  role: CoachRole;
  /** id of this role's full tour */
  mainTourId: string;
  register: (id: string, node: any) => void;
  /** A scrolling screen says how to scroll so that one of its parts comes into view (see useCoachScroller). */
  registerScroller: (id: string, scroller: Scroller | null) => void;
  /** Start a tour now (also used by the "Guided tour" row in Settings). */
  start: (tourId: string) => void;
  /** Start a tour only if this user has not seen it yet. */
  startOnce: (tourId: string) => void;
  /** Forget what was shown and turn the tips back on. */
  resetTips: () => Promise<void>;
}

const CoachContext = createContext<CoachApi | null>(null);

export function useCoach(): CoachApi | null {
  return useContext(CoachContext);
}

/** target('id') -> props to spread on a <View> so the tour can light it up. Safe without a provider. */
export function useCoachTarget() {
  const coach = useCoach();
  const register = coach?.register;
  return useCallback(
    (id: string) => ({
      ref: (node: any) => register?.(id, node),
      collapsable: false as const,
    }),
    [register]
  );
}

/**
 * Put in a scrolling screen whose parts the tour lights up, so the tour can scroll a part into view
 * when the student has scrolled away from it:  useCoachScroller(['home-stats', 'home-quest'], scrollRef, scrollY)
 * (scrollY = the Animated.Value the screen's onScroll already writes the vertical offset into).
 */
export function useCoachScroller(ids: string[], scrollRef: React.RefObject<any>, scrollY: Animated.Value) {
  const coach = useCoach();
  const registerScroller = coach?.registerScroller;
  const offset = useRef(0);
  useEffect(() => {
    const sub = scrollY.addListener(({ value }) => { offset.current = value; });
    return () => scrollY.removeListener(sub);
  }, [scrollY]);
  const key = ids.join('|');
  useEffect(() => {
    if (!registerScroller) return;
    const scroller: Scroller = {
      scrollBy: (dy: number) => {
        const node = scrollRef.current;
        const target = Math.max(0, offset.current + dy);
        if (node?.scrollTo) node.scrollTo({ y: target, animated: true });
        else node?.getNode?.()?.scrollTo?.({ y: target, animated: true });
      },
    };
    ids.forEach((id) => registerScroller(id, scroller));
    return () => ids.forEach((id) => registerScroller(id, null));
  }, [registerScroller, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Put in a screen: its tip shows the first time the user opens it. */
export function useScreenTour(tourId: string) {
  const coach = useCoach();
  const startOnce = coach?.startOnce;
  useFocusEffect(
    useCallback(() => {
      startOnce?.(tourId);
    }, [startOnce, tourId])
  );
}

// ------------------------------------------------------------------ provider
export function CoachProvider({ children, role = 'teacher' }: { children: React.ReactNode; role?: CoachRole }) {
  const MAIN_TOUR_ID = MAIN_TOUR_IDS[role];
  const { user } = useAuth();
  const userId = user?.id;
  const router = useRouter();

  const targets = useRef(new Map<string, any>());
  const startedThisSession = useRef(new Set<string>());
  const lastRoute = useRef<string | null>(null); // the screen the tour last opened
  const [tourId, setTourId] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const activeRef = useRef<string | null>(null);
  activeRef.current = tourId;

  const register = useCallback((id: string, node: any) => {
    if (node) targets.current.set(id, node);
    else targets.current.delete(id);
  }, []);

  const scrollers = useRef(new Map<string, Scroller>());
  const registerScroller = useCallback((id: string, scroller: Scroller | null) => {
    if (scroller) scrollers.current.set(id, scroller);
    else scrollers.current.delete(id);
  }, []);

  const open = useCallback((id: string) => {
    startedThisSession.current.add(id);
    lastRoute.current = null; // the first step always opens its screen
    setIndex(0);
    setTourId(id);
  }, []);

  const start = useCallback((id: string) => {
    if (COACH_TOURS[id]) open(id);
  }, [open]);

  const startOnce = useCallback((id: string) => {
    const def = COACH_TOURS[id];
    if (userId == null || !def || startedThisSession.current.has(id) || activeRef.current) return;
    (async () => {
      if (def.kind === 'tips' && (await tipsAreOff(userId))) return;
      if (await hasSeenTour(userId, id)) return;
      setTimeout(() => {
        if (!activeRef.current && !startedThisSession.current.has(id)) open(id);
      }, 600); // let the screen finish sliding in first
    })();
  }, [userId, open]);

  const resetTips = useCallback(async () => {
    if (userId == null) return;
    startedThisSession.current.clear();
    await resetTours(userId, tourIdsFor(role));
  }, [userId, role]);

  // Teachers who already saw the old welcome pop-up get the guided tour once, too.
  // (A brand-new teacher gets it right after the welcome pop-up, see WelcomeGuide.tsx.)
  useEffect(() => {
    if (userId == null) return;
    let alive = true;
    (async () => {
      if (!(await hasSeenGuide(userId))) return;
      if (await hasSeenTour(userId, MAIN_TOUR_ID)) return;
      setTimeout(() => {
        if (alive && !activeRef.current && !startedThisSession.current.has(MAIN_TOUR_ID)) open(MAIN_TOUR_ID);
      }, 1500);
    })();
    return () => { alive = false; };
  }, [userId, open, MAIN_TOUR_ID]);

  const def = tourId ? COACH_TOURS[tourId] : null;
  const step = def ? def.steps[index] : null;

  function end(finished = false) {
    if (userId != null && tourId) {
      markTourSeen(userId, tourId);
      // walked through the whole tour: its screens' first-visit tips would only repeat it
      if (finished && tourId === MAIN_TOUR_ID) TIPS_COVERED_BY_MAIN_TOUR[role].forEach((t) => { markTourSeen(userId, t); startedThisSession.current.add(t); });
    }
    setTourId(null);
  }

  function next() {
    if (!def) return;
    if (index >= def.steps.length - 1) end(true);
    else setIndex(index + 1);
  }

  function back() {
    if (index > 0) setIndex(index - 1);
  }

  async function tipsOffAndEnd() {
    if (userId != null) await setTipsOff(userId, true);
    end();
  }

  const api = useMemo<CoachApi>(
    () => ({ role, mainTourId: MAIN_TOUR_ID, register, registerScroller, start, startOnce, resetTips }),
    [role, MAIN_TOUR_ID, register, registerScroller, start, startOnce, resetTips],
  );

  return (
    <CoachContext.Provider value={api}>
      <View style={{ flex: 1 }}>
      {children}
      {def && step ? (
        <CoachOverlay
          // one overlay for the whole tour: it animates from step to step
          key={tourId}
          role={role}
          step={step}
          index={index}
          total={def.steps.length}
          isTips={def.kind === 'tips'}
          targets={targets.current}
          scrollers={scrollers.current}
          onNext={next}
          onBack={back}
          onSkip={() => end(false)}
          onTipsOff={tipsOffAndEnd}
          navigate={(route) => {
            // true = we really changed screen (the new screen needs a moment to appear)
            if (lastRoute.current === route) return false;
            lastRoute.current = route;
            router.navigate(route as any);
            return true;
          }}
        />
      ) : null}
      </View>
    </CoachContext.Provider>
  );
}

// ------------------------------------------------------------------ the overlay
// ONE overlay stays mounted for the whole tour. Going to the next step does not remount it:
// the light "hole" glides to the new part, the card fades out, moves and fades back in.
const EASE = Easing.inOut(Easing.cubic);
const MOVE_MS = 380;
const BORDER = 2600; // thickness of the dim layer's border (bigger than any phone screen)

function CoachOverlay({
  role, step, index, total, isTips, targets, scrollers, onNext, onBack, onSkip, onTipsOff, navigate,
}: {
  role: CoachRole;
  step: CoachStep;
  index: number;
  total: number;
  isTips: boolean;
  targets: Map<string, any>;
  scrollers: Map<string, Scroller>;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  onTipsOff: () => void;
  navigate: (route: string) => boolean;
}) {
  // Drawn INSIDE the app window (not in a Modal), so coordinates match measureInWindow.
  // We still subtract the overlay's own origin so it is exact on every phone.
  const rootRef = useRef<View>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const ready = size.w > 0 && size.h > 0;

  // what the card currently shows (changes while the card is faded out)
  const [shown, setShown] = useState<{ step: CoachStep; index: number } | null>(null);
  const cardHRef = useRef(0);
  const firstRef = useRef(true);
  const closingRef = useRef(false);

  // animated values (layout props -> JS driver; opacity/transform -> native driver)
  const hx = useRef(new Animated.Value(0)).current;
  const hy = useRef(new Animated.Value(0)).current;
  const hw = useRef(new Animated.Value(0)).current;
  const hh = useRef(new Animated.Value(0)).current;
  const ringOp = useRef(new Animated.Value(0)).current; // JS (same node as the layout props)
  const cardTop = useRef(new Animated.Value(0)).current; // native (translateY)
  const cardOp = useRef(new Animated.Value(0)).current; // native
  const cardSlide = useRef(new Animated.Value(14)).current; // native
  const rootOp = useRef(new Animated.Value(0)).current; // native

  const holeTo = useCallback((r: Rect | null, animate: boolean) => {
    const { w: W, h: H } = sizeRef.current;
    let x = W / 2, y = H / 2, w = 0, h = 0;
    if (r) {
      x = Math.max(0, r.x - PAD);
      y = Math.max(0, r.y - PAD);
      w = Math.max(0, Math.min(W - x, r.w + PAD * 2));
      h = Math.max(0, Math.min(H - y, r.h + PAD * 2));
    }
    const to = [[hx, x], [hy, y], [hw, w], [hh, h]] as const;
    if (!animate) {
      to.forEach(([v, n]) => v.setValue(n));
      ringOp.setValue(r ? 1 : 0);
      return;
    }
    Animated.parallel([
      ...to.map(([v, n]) => Animated.timing(v, { toValue: n, duration: MOVE_MS, easing: EASE, useNativeDriver: false })),
      Animated.timing(ringOp, { toValue: r ? 1 : 0, duration: MOVE_MS, useNativeDriver: false }),
    ]).start();
  }, [hx, hy, hw, hh, ringOp]);

  // Walk to the current step: fade the card out, open the screen if needed, find the part, move, fade in.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => {
      timers.push(setTimeout(() => { if (!cancelled) fn(); }, ms));
    };

    const place = (r: Rect | null) => {
      const { h: H } = sizeRef.current;
      const cardH = cardHRef.current || 250;
      let top: number;
      if (r) {
        const below = r.y + r.h / 2 < H / 2;
        top = below ? r.y + r.h + PAD + 14 : r.y - PAD - 14 - cardH;
      } else {
        top = (H - cardH) / 2;
      }
      // the card always stays fully on the screen
      top = Math.max(16, Math.min(top, H - cardH - 16));
      const first = firstRef.current;
      firstRef.current = false;
      holeTo(r, true);
      if (first) cardTop.setValue(top);
      cardSlide.setValue(14);
      Animated.parallel([
        Animated.timing(cardTop, { toValue: top, duration: first ? 0 : MOVE_MS, easing: EASE, useNativeDriver: true }),
        Animated.timing(cardOp, { toValue: 1, duration: 260, delay: 120, useNativeDriver: true }),
        Animated.timing(cardSlide, { toValue: 0, duration: 320, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]).start();
    };

    const reveal = (r: Rect | null) => {
      setShown({ step, index });
      later(() => place(r), 70); // let the new text lay out first, then we know the card height
    };

    let scrolled = false;
    // the lit-up part must be on screen (not under the sticky header or the tab bar); otherwise scroll to it once
    const onScreen = (r: Rect) => {
      const { h: H } = sizeRef.current;
      return r.y >= 80 && r.y + Math.min(r.h, H * 0.5) <= H - 110;
    };
    const show = (r: Rect) => {
      const { w: W, h: H } = sizeRef.current;
      // completely off screen even after scrolling: plain card in the middle, never a card off the edge
      if (r.y + r.h <= 0 || r.y >= H || r.x + r.w <= 0 || r.x >= W) { reveal(null); return; }
      reveal(r);
    };

    const measure = (tries: number) => {
      if (!step.target) { reveal(null); return; }
      const node = targets.get(step.target);
      const root = rootRef.current;
      const retry = () => {
        if (tries >= 10) reveal(null); // not found: show the card in the middle, never get stuck
        else later(() => measure(tries + 1), 150);
      };
      if (node && root && typeof node.measureInWindow === 'function') {
        root.measureInWindow((ox: number, oy: number) => {
          if (cancelled) return;
          node.measureInWindow((x: number, y: number, w: number, h: number) => {
            if (cancelled) return;
            if (w > 0 && h > 0 && Number.isFinite(x) && Number.isFinite(y)) {
              const r = { x: x - (ox || 0), y: y - (oy || 0), w, h };
              const scroller = step.target ? scrollers.get(step.target) : undefined;
              if (!onScreen(r) && scroller && !scrolled) {
                scrolled = true;
                holeTo(null, true); // darken while the page scrolls
                scroller.scrollBy(r.y - sizeRef.current.h * 0.22);
                later(() => measure(tries), 480); // measure again once the page has scrolled
              } else show(r);
            } else retry();
          });
        });
      } else retry();
    };

    const go = () => {
      const changedScreen = !!step.route && navigate(step.route);
      if (changedScreen) holeTo(null, true); // darken while the other screen slides in
      later(() => measure(0), changedScreen ? 650 : 30);
    };

    if (firstRef.current) {
      holeTo(null, false); // start closed in the middle, then open onto the first part
      Animated.timing(rootOp, { toValue: 1, duration: 260, useNativeDriver: true }).start();
      go();
    } else {
      Animated.timing(cardOp, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
        if (!cancelled) go();
      });
    }
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [index, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // fade out, then tell the provider (Next on the last step, Skip, "don't show tips")
  const closeThen = useCallback((fn: () => void) => {
    if (closingRef.current) return;
    closingRef.current = true;
    Animated.parallel([
      Animated.timing(rootOp, { toValue: 0, duration: 200, useNativeDriver: true }),
      Animated.timing(cardOp, { toValue: 0, duration: 140, useNativeDriver: true }),
    ]).start(() => fn());
  }, [rootOp, cardOp]);

  const skip = useCallback(() => closeThen(onSkip), [closeThen, onSkip]);

  // Android back button = Skip
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { skip(); return true; });
    return () => sub.remove();
  }, [skip]);

  const sh = shown;
  const isLast = sh ? sh.index === total - 1 : false;
  // Mateo guides the students; he shrinks on small phones so the card always fits
  const { width: winW } = useWindowDimensions();
  const mateoOn = role === 'student';
  const mateoH = Math.round(Math.max(120, Math.min(170, winW * 0.42)));
  const mateoW = Math.round(mateoH * 0.76);

  return (
    <View
      ref={rootRef}
      collapsable={false}
      style={styles.fill}
      pointerEvents="box-none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      <Animated.View style={[StyleSheet.absoluteFillObject, { opacity: rootOp }]} pointerEvents="box-none">
        {/* swallows every tap while the tour is open (also the lit-up part) */}
        <View style={StyleSheet.absoluteFillObject} onStartShouldSetResponder={() => true} />
        {/* ONE dim layer: a huge transparent-centred border. The centre is the light hole, so there are
            no seams between separate blocks and it glides as a single piece. */}
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: Animated.subtract(hx, BORDER),
            top: Animated.subtract(hy, BORDER),
            width: Animated.add(hw, BORDER * 2),
            height: Animated.add(hh, BORDER * 2),
            borderWidth: BORDER,
            borderColor: DIM,
            borderRadius: BORDER + 18,
          }}
        />
        <Animated.View
          pointerEvents="none"
          style={[styles.ring, { top: hy, left: hx, width: hw, height: hh, opacity: ringOp }]}
        />

        {sh ? (
          <Animated.View
            style={[
              styles.cardPos,
              { top: 0, opacity: cardOp, transform: [{ translateY: Animated.add(cardTop, cardSlide) }] },
            ]}
            onLayout={(e) => { cardHRef.current = e.nativeEvent.layout.height; }}
          >
            {/* Mateo (students) + the speech card */}
            <View style={styles.speechRow}>
              {mateoOn ? (
                <Image
                  source={MATEO[sh.step.pose ?? 'greeting']}
                  resizeMode="contain"
                  style={{ width: mateoW, height: mateoH, marginBottom: -6 }}
                  accessibilityIgnoresInvertColors
                />
              ) : null}
              <View style={[styles.card, mateoOn && styles.cardSpeech]}>
                <Text style={styles.kicker}>{mateoOn ? 'MATEO · HEAD WAITER' : isTips ? 'TIP' : `${sh.index + 1} OF ${total}`}</Text>
                <Text style={styles.title}>{sh.step.title}</Text>
                <Text style={styles.body}>{sh.step.body}</Text>
              </View>
            </View>

            {/* controls */}
            <View style={styles.controls}>
              <View style={styles.pips} accessible accessibilityLabel={`Tip ${sh.index + 1} of ${total}`}>
                {total > 1
                  ? Array.from({ length: total }).map((_, i) => (
                    <View key={i} style={[styles.pip, i === sh.index && styles.pipOn, i < sh.index && styles.pipDone]} />
                  ))
                  : null}
              </View>
              {!isLast ? (
                <Pressable onPress={skip} style={styles.skipBtn} hitSlop={6} accessibilityRole="button" accessibilityLabel="Skip">
                  <Text style={styles.skip}>Skip</Text>
                </Pressable>
              ) : null}
              {sh.index > 0 ? (
                <Pressable onPress={onBack} style={({ pressed }) => [styles.roundBtn, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel="Back">
                  <Ionicons name="chevron-back" size={18} color={COLORS.paper} />
                </Pressable>
              ) : null}
              <Pressable
                style={({ pressed }) => [styles.nextBtn, isLast && styles.nextBtnLast, pressed && { transform: [{ scale: 0.96 }] }]}
                onPress={() => (isLast ? closeThen(onNext) : onNext())}
                accessibilityRole="button"
              >
                <Text style={styles.nextText}>{isLast ? (isTips ? 'Got it' : mateoOn ? 'Start playing' : 'Done') : 'Next'}</Text>
              </Pressable>
            </View>

            {isTips ? (
              <TouchableOpacity onPress={() => closeThen(onTipsOff)} style={styles.tipsOff} accessibilityRole="button">
                <Text style={styles.tipsOffText}>Don't show tips again</Text>
              </TouchableOpacity>
            ) : null}
          </Animated.View>
        ) : null}
      </Animated.View>
    </View>
  );
}

// ------------------------------------------------------------------ Settings rows
export function GuidedTourRow() {
  const coach = useCoach();
  const [done, setDone] = useState(false);
  if (!coach) return null;
  return (
    <>
      <TouchableOpacity
        style={styles.row}
        onPress={() => coach.start(coach.mainTourId)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Guided tour"
      >
        <Ionicons name="compass-outline" size={20} color={BROWN} />
        <Text style={styles.rowText}>Guided tour</Text>
        <Ionicons name="chevron-forward" size={16} color={MUTED} style={{ marginLeft: 'auto' }} />
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.row}
        onPress={async () => { await coach.resetTips(); setDone(true); }}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Show tips again"
      >
        <Ionicons name="bulb-outline" size={20} color={BROWN} />
        <Text style={styles.rowText}>{done ? 'Tips will show again' : 'Show tips again'}</Text>
        <Ionicons name={done ? 'checkmark' : 'chevron-forward'} size={16} color={MUTED} style={{ marginLeft: 'auto' }} />
      </TouchableOpacity>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject, zIndex: 9999, elevation: 50 },
  dim: { position: 'absolute', backgroundColor: DIM },
  ring: { position: 'absolute', borderRadius: 16, borderWidth: 3, borderStyle: 'dashed', borderColor: COLORS.goldLight },
  cardPos: { position: 'absolute', left: 12, right: 12 },
  speechRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  card: {
    flex: 1, backgroundColor: COLORS.paper, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12,
    ...(Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
      default: { elevation: 12 },
    }) as object),
  },
  // speech bubble: the corner next to Mateo is sharp
  cardSpeech: { borderBottomLeftRadius: 4 },
  kicker: { fontFamily: FONT.heavy, fontSize: 11, letterSpacing: 1.3, color: COLORS.redLabel },
  title: { fontFamily: FONT.display, fontSize: 19, lineHeight: 24, color: COLORS.ink, marginTop: 2 },
  body: { fontFamily: FONT.body, fontSize: 15, lineHeight: 21, color: COLORS.body, marginTop: 4 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  pips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  pip: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(251,243,226,0.35)' },
  pipDone: { backgroundColor: COLORS.goldLight },
  pipOn: { width: 22, backgroundColor: COLORS.goldLight },
  skipBtn: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  skip: { fontFamily: FONT.heavy, fontSize: 15, color: COLORS.paperInset },
  roundBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: 'rgba(251,243,226,0.6)', alignItems: 'center', justifyContent: 'center' },
  nextBtn: {
    minHeight: 44, paddingHorizontal: 20, borderRadius: 999, backgroundColor: COLORS.red, alignItems: 'center', justifyContent: 'center',
    borderBottomWidth: 3, borderBottomColor: COLORS.redShadow,
  },
  nextBtnLast: { backgroundColor: COLORS.green, borderBottomColor: COLORS.greenDark },
  nextText: { fontFamily: FONT.heavy, fontSize: 15, color: COLORS.paper, includeFontPadding: false },
  tipsOff: { alignSelf: 'center', marginTop: 10, paddingVertical: 8 },
  tipsOffText: { fontFamily: FONT.bold, fontSize: 13, color: COLORS.paperInset, textDecorationLine: 'underline' },

  row: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 14 },
  rowText: { fontSize: 14, fontWeight: '800', color: BROWN },
});