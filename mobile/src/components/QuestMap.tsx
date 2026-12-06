// mobile/src/components/QuestMap.tsx
// The student's quests drawn as a journey in the café (the café picture stays still behind it): a red table runner winds up the page,
// each quest is a plate on it (first quest at the bottom, the trophy plate at the top).
//   - plate rims: Finished = green + check, Ongoing = gold + clock (bigger, glowing, bobbing), Not started = grey + lock
//   - under each plate a small paper ticket with the quest TITLE only
//   - tap a plate to see its info ticket; tap the same plate again to open it; tap the empty map to close it
//   - the runner is bright up to the quest the student is on, and the map opens scrolled to it
// Drawn with react-native-svg (development build). All motion uses the native driver.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, Animated, Easing,
  RefreshControl, LayoutChangeEvent, Platform,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import QuestCover from './QuestCover';
import { PressableScale, motionReduced } from './Motion';
import { NAV_CLEARANCE } from './FloatingTabBar';
import { QuestProgress } from '../types/assignments';
import { COLORS, FONT } from '../theme/theme';

export type MapStatus = 'in_progress' | 'completed' | 'not_started';
export interface MapEntry { item: QuestProgress; status: MapStatus }

interface Props {
  entries: MapEntry[];
  onOpen: (item: QuestProgress) => void;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Height of the screen's top bar that floats over the map. */
  topInset?: number;
  /** Optional extra controls shown floating under the top bar (the legend is always shown). */
  toolbar?: React.ReactNode;
}

const BG = require('../../assets/images/home-bg4.jpg'); // same café picture as Home

// One look per state (colour + icon + word in the legend)
const STATUS = {
  completed:   { label: 'Finished',    rim: '#5FB07F', badge: COLORS.greenBright, icon: 'checkmark' as const },
  in_progress: { label: 'Ongoing',     rim: COLORS.gold, badge: COLORS.goldLight, icon: 'time-outline' as const },
  not_started: { label: 'Not started', rim: COLORS.locked, badge: COLORS.faint, icon: 'lock-closed' as const },
} as const;

const X_PATTERN = [0.3, 0.7, 0.3, 0.7]; // where each quest sits across the width (zig-zag)

type Pt = { x: number; y: number };

function seg(a: Pt, b: Pt) {
  const my = (a.y + b.y) / 2;
  return ` C ${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
}

// ---------------------------------------------------------------- legend (chalkboard)
function Legend({ k, showRedo }: { k: number; showRedo: boolean }) {
  const fs = Math.round(13 * k);
  return (
    <View
      style={[styles.legend, { paddingHorizontal: Math.round(14 * k), paddingVertical: Math.round(7 * k), borderWidth: Math.max(3, Math.round(4 * k)) }]}
      pointerEvents="none"
    >
      {(['completed', 'in_progress', 'not_started'] as const).map((key) => (
        <View key={key} style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: STATUS[key].rim }]} />
          <Text style={[styles.legendText, { fontSize: fs, lineHeight: Math.round(fs * 1.3) }]} numberOfLines={1}>{STATUS[key].label}</Text>
        </View>
      ))}
      {showRedo ? (
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.legendRedo]}>
            <Ionicons name="refresh" size={8} color={COLORS.paper} />
          </View>
          <Text style={[styles.legendText, { fontSize: fs, lineHeight: Math.round(fs * 1.3) }]} numberOfLines={1}>Redo</Text>
        </View>
      ) : null}
    </View>
  );
}

const needsRedo = (item: QuestProgress) => item.review_status === 'resubmit';

// ---------------------------------------------------------------- the map
export default function QuestMap({ entries, onOpen, refreshing = false, onRefresh, topInset = 0, toolbar }: Props) {
  const { width: W, height: winH } = useWindowDimensions();
  const k = Math.max(0.85, Math.min(W / 390, 1.25)); // size factor for small phones .. tablets
  const s = (v: number) => Math.round(v * k);

  const scrollRef = useRef<ScrollView>(null);
  const [viewH, setViewH] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const didScroll = useRef(false);

  const NODE = s(92); // plate size
  const NODE_CUR = s(124); // plate size for the quest the student is on
  const STEP_Y = s(210); // vertical distance between two quests
  const TOP_PAD = topInset + s(330); // floating bar + legend, then the trophy plate below them (no overlap)
  const LABEL_W = s(160);
  const BUBBLE_W = s(176);

  const n = entries.length;
  // The quest the student is on (computed below) decides the first plate's size, so START sits under its title ticket
  const firstIsCur0 = entries.length > 0 && (() => {
    let i = entries.findIndex((e) => e.status === 'in_progress');
    if (i < 0) i = entries.findIndex((e) => e.status === 'not_started');
    return (i < 0 ? Math.max(0, entries.length - 1) : i) === 0;
  })();
  const S0 = firstIsCur0 ? NODE_CUR : NODE;
  const START_GAP = S0 / 2 + s(92); // plate half + title ticket (up to 2 lines) + breathing room
  const bottomPad = NAV_CLEARANCE + START_GAP + s(70);
  const H = TOP_PAD + Math.max(0, n - 1) * STEP_Y + bottomPad;

  // The quest the student is on: first one in progress, else first not started, else the last one
  const current = useMemo(() => {
    let i = entries.findIndex((e) => e.status === 'in_progress');
    if (i < 0) i = entries.findIndex((e) => e.status === 'not_started');
    return i < 0 ? Math.max(0, n - 1) : i;
  }, [entries, n]);
  const allDone = n > 0 && entries.every((e) => e.status === 'completed');
  const shown = selected !== null && selected < n ? selected : null;

  const pts: Pt[] = useMemo(
    () => entries.map((_, i) => ({
      x: n === 1 ? W * 0.5 : W * X_PATTERN[i % X_PATTERN.length],
      y: H - bottomPad - i * STEP_Y,
    })),
    [entries, n, W, H, bottomPad, STEP_Y],
  );

  const finishPt: Pt | null = n > 0 ? { x: W * 0.5, y: pts[n - 1].y - s(150) } : null;

  const roads = useMemo(() => {
    if (n === 0 || !finishPt) return { full: '', done: '' };
    const start: Pt = { x: pts[0].x, y: pts[0].y + START_GAP + s(22) };
    let full = `M ${start.x} ${start.y} L ${pts[0].x} ${pts[0].y}`;
    let done = full;
    for (let i = 1; i < n; i++) {
      full += seg(pts[i - 1], pts[i]);
      if (i <= current) done += seg(pts[i - 1], pts[i]);
    }
    full += seg(pts[n - 1], finishPt);
    if (allDone) done = full;
    return { full, done };
  }, [pts, n, current, allDone, finishPt?.x, finishPt?.y, START_GAP]);

  // Open already scrolled to the current quest (once)
  useEffect(() => {
    if (didScroll.current || !viewH || n === 0) return;
    didScroll.current = true;
    const y = Math.max(0, Math.min(H - viewH, pts[current].y - viewH / 2));
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y, animated: false }));
  }, [viewH, n, H, pts, current]);

  // Glow + gentle bobbing for the current quest (native driver)
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (motionReduced()) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const glowScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
  const glowOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 0.45] });
  const bob = pulse.interpolate({ inputRange: [0, 1], outputRange: [0, -5] });

  // Info ticket pops in
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (shown === null) return;
    pop.setValue(0);
    if (motionReduced()) { pop.setValue(1); return; }
    Animated.spring(pop, { toValue: 1, friction: 7, tension: 140, useNativeDriver: true }).start();
  }, [shown, pop]);

  function renderNode(e: MapEntry, i: number) {
    const { item, status } = e;
    const p = pts[i];
    const isCur = i === current;
    const st = STATUS[status];
    const S = isCur ? NODE_CUR : NODE;
    const rim = Math.round(S * 0.08);
    const photo = S - rim * 2 - 4;
    const tilt = i % 2 ? '1.5deg' : '-1.5deg';
    const redo = needsRedo(item);

    const plate = (
      <View style={[styles.plate, { width: S, height: S, borderRadius: S / 2, borderWidth: rim, borderColor: st.rim }]}>
        <View style={{ width: photo, height: photo, borderRadius: photo / 2, overflow: 'hidden' }}>
          <QuestCover url={item.quest_cover_image_url} style={{ width: photo, height: photo }} iconSize={Math.round(photo * 0.42)} />
          {status === 'not_started' ? <View style={styles.dim} /> : null}
        </View>
        <View style={[styles.numBadge, { width: s(30), height: s(30), borderRadius: s(15), left: -s(4), top: -s(4) }]}>
          <Text style={[styles.numText, { fontSize: s(14) }]}>{i + 1}</Text>
        </View>
        <View style={[styles.stateBadge, { width: s(32), height: s(32), borderRadius: s(16), right: -s(4), bottom: -s(4), backgroundColor: redo ? COLORS.red : st.badge }]}>
          <Ionicons name={redo ? 'refresh' : st.icon} size={s(16)} color={redo || status !== 'in_progress' ? COLORS.paper : COLORS.ink} />
        </View>
        {redo ? (
          <View style={[styles.redoTag, { right: -s(14), top: -s(8), paddingHorizontal: s(7) }]}>
            <Text style={[styles.redoText, { fontSize: s(11), lineHeight: s(15) }]}>REDO</Text>
          </View>
        ) : null}
      </View>
    );

    const labelLeft = Math.max(8, Math.min(W - 8 - LABEL_W, p.x - LABEL_W / 2));

    return (
      <React.Fragment key={item.id}>
        {isCur && !motionReduced() ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.glow, {
              left: p.x - S, top: p.y - S, width: S * 2, height: S * 2, borderRadius: S,
              opacity: glowOpacity, transform: [{ scale: glowScale }],
            }]}
          />
        ) : null}

        <PressableScale
          // first tap shows the info ticket, tapping the same plate again opens the quest
          onPress={() => (shown === i ? onOpen(item) : setSelected(i))}
          accessibilityRole="button"
          accessibilityLabel={`${i + 1}. ${item.quest_title}, ${st.label}${redo ? ', redo asked by your teacher' : ''}`}
          containerStyle={{ position: 'absolute', left: p.x - S / 2, top: p.y - S / 2, width: S, height: S }}
          scaleTo={0.92}
        >
          {isCur && !motionReduced() ? <Animated.View style={{ transform: [{ translateY: bob }] }}>{plate}</Animated.View> : plate}
        </PressableScale>

        {shown !== i ? (
          <View
            pointerEvents="none"
            style={[
              styles.label,
              { left: labelLeft, top: p.y + S / 2 + s(14), width: LABEL_W, borderTopColor: st.rim, paddingHorizontal: s(10), paddingVertical: s(8), transform: [{ rotate: tilt }] },
            ]}
          >
            <Text style={[styles.labelText, { fontSize: s(15), lineHeight: s(19) }]} numberOfLines={2}>{item.quest_title}</Text>
          </View>
        ) : null}
      </React.Fragment>
    );
  }

  function renderBubble() {
    if (n === 0 || shown === null) return null;
    const { item, status } = entries[shown];
    const st = STATUS[status];
    const p = pts[shown];
    const S = shown === current ? NODE_CUR : NODE;
    const left = Math.max(10, Math.min(W - 10 - BUBBLE_W, p.x < W / 2 ? p.x + S / 2 + 8 : p.x - S / 2 - 8 - BUBBLE_W));
    const pct = Math.max(0, Math.min(100, Math.round(item.percent_complete)));
    const redo = needsRedo(item);
    const btn =
      redo ? { text: 'Redo quest', bg: COLORS.red, edge: COLORS.redShadow }
      : status === 'not_started' ? { text: 'Start quest', bg: COLORS.red, edge: COLORS.redShadow }
      : status === 'completed' ? { text: 'View quest', bg: COLORS.green, edge: COLORS.greenDark }
      : { text: 'Continue', bg: COLORS.red, edge: COLORS.redShadow };

    return (
      // an empty onPress so touching the ticket itself doesn't count as touching the map behind it
      <Pressable onPress={() => {}} style={{ position: 'absolute', left, top: p.y - s(76), width: BUBBLE_W }}>
        <Animated.View style={[styles.bubble, { padding: s(12), gap: s(7), opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}>
          <View style={[styles.pin, { backgroundColor: st.rim }]} />
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <View style={[styles.chip, { backgroundColor: st.rim }]}>
              <Text style={[styles.chipText, { fontSize: s(10) }]}>{st.label.toUpperCase()}</Text>
            </View>
            {redo ? (
              <View style={[styles.chip, { backgroundColor: COLORS.red }]}>
                <Text style={[styles.chipText, { fontSize: s(10), color: COLORS.paper }]}>REDO</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.bubbleTitle, { fontSize: s(16), lineHeight: s(20) }]} numberOfLines={3}>{item.quest_title}</Text>
          <View style={styles.barOuter}>
            <View style={[styles.barInner, { width: `${pct}%`, backgroundColor: status === 'completed' ? COLORS.greenBright : COLORS.gold }]} />
          </View>
          <Text style={[styles.bubbleMeta, { fontSize: s(12) }]}>
            {redo ? 'Your teacher asked for a redo' : status === 'not_started' ? 'Not started yet' : status === 'completed' ? 'All steps done' : `${pct}% complete`}
          </Text>
          <PressableScale
            onPress={() => onOpen(item)}
            style={[styles.bubbleBtn, { backgroundColor: btn.bg, borderBottomColor: btn.edge, minHeight: Math.max(44, s(44)) }]}
            accessibilityRole="button"
            accessibilityLabel={`${btn.text}: ${item.quest_title}`}
          >
            <Text style={[styles.bubbleBtnText, { fontSize: s(14) }]}>{btn.text}</Text>
          </PressableScale>
        </Animated.View>
      </Pressable>
    );
  }


  return (
    <View style={styles.root}>
      {/* fixed café background: fills the whole screen and does not move while the map scrolls */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image source={BG} resizeMode="cover" style={{ width: W, height: winH }} fadeDuration={0} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(36,22,14,0.62)' }]} />
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        onLayout={(e: LayoutChangeEvent) => setViewH(e.nativeEvent.layout.height)}
        showsVerticalScrollIndicator={false}
        decelerationRate="normal"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} progressViewOffset={topInset} /> : undefined}
      >
        {/* tapping the empty map closes the info ticket */}
        <Pressable style={{ width: W, height: H }} onPress={() => setSelected(null)}>
          {/* the table runner */}
          {n > 0 ? (
            <Svg width={W} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
              <Path d={roads.full} stroke="#3A120E" strokeWidth={s(50)} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d={roads.full} stroke="#7A3A30" strokeWidth={s(40)} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d={roads.done} stroke={COLORS.red} strokeWidth={s(40)} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d={roads.full} stroke={COLORS.paper} strokeWidth={3} strokeLinecap="round" strokeDasharray="12 12" fill="none" opacity={0.85} />
            </Svg>
          ) : null}

          {/* START: small chalkboard sign */}
          {n > 0 ? (
            <View style={[styles.startSign, { left: pts[0].x - s(52), top: pts[0].y + START_GAP, width: s(104), height: s(44) }]}>
              <Text style={[styles.startText, { fontSize: s(24), lineHeight: s(30) }]}>Start</Text>
            </View>
          ) : null}

          {/* FINISH: trophy plate */}
          {finishPt ? (
            <>
              <View
                style={[
                  styles.finish,
                  { left: finishPt.x - s(48), top: finishPt.y - s(48), width: s(96), height: s(96), borderRadius: s(48), borderWidth: s(6) },
                  !allDone && styles.finishLocked,
                ]}
              >
                <Ionicons name="trophy" size={s(42)} color={COLORS.ink} />
              </View>
              <View style={[styles.finishTag, { left: finishPt.x - s(120), top: finishPt.y - s(18), paddingHorizontal: s(12) }]}>
                <Text style={[styles.finishTagText, { fontSize: s(22) }]}>Finish!</Text>
              </View>
            </>
          ) : null}

          {entries.map(renderNode)}
          {renderBubble()}
        </Pressable>
      </ScrollView>

      {/* floating under the screen's top bar: optional controls + the legend */}
      <View pointerEvents="box-none" style={[styles.overlay, { top: topInset + s(6), left: s(16), right: s(16) }]}>
        {toolbar}
        <Legend k={k} showRedo={entries.some((e) => needsRedo(e.item))} />
      </View>
    </View>
  );
}

const paper = Platform.select({
  ios: { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } },
  default: { elevation: 7 },
}) as object;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.woodDark },
  scroll: { flex: 1 },
  overlay: { position: 'absolute', gap: 8, alignItems: 'center' },
  legend: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', columnGap: 14, rowGap: 4, borderRadius: 8,
    backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, flexWrap: 'wrap', maxWidth: '100%', ...paper,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: COLORS.chalk },
  legendText: { fontFamily: FONT.heavy, color: COLORS.chalk, includeFontPadding: false, textAlignVertical: 'center' },
  legendRedo: { width: 14, height: 14, borderRadius: 7, backgroundColor: COLORS.red, alignItems: 'center', justifyContent: 'center' },
  redoTag: {
    position: 'absolute', backgroundColor: COLORS.red, borderRadius: 4, paddingVertical: 1, borderWidth: 2, borderColor: COLORS.paper,
    transform: [{ rotate: '8deg' }],
  },
  redoText: { fontFamily: FONT.heavy, color: COLORS.paper, letterSpacing: 0.8, includeFontPadding: false },

  glow: { position: 'absolute', backgroundColor: 'rgba(243,199,122,0.4)' },
  plate: {
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF7',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 12, shadowOffset: { width: 0, height: 8 } },
      default: { elevation: 10 },
    }),
  },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(168,154,130,0.45)' },
  numBadge: {
    position: 'absolute', backgroundColor: COLORS.woodDark, borderWidth: 3, borderColor: COLORS.paper,
    alignItems: 'center', justifyContent: 'center',
  },
  numText: { fontFamily: FONT.heavy, color: COLORS.paper },
  stateBadge: { position: 'absolute', borderWidth: 3, borderColor: COLORS.paper, alignItems: 'center', justifyContent: 'center' },

  label: { position: 'absolute', backgroundColor: COLORS.paper, borderRadius: 3, borderTopWidth: 4, alignItems: 'center', ...paper },
  labelText: { fontFamily: FONT.display, color: COLORS.ink, textAlign: 'center' },

  bubble: { backgroundColor: COLORS.paper, borderRadius: 4, ...paper },
  pin: {
    position: 'absolute', top: -10, left: '50%', marginLeft: -9, width: 18, height: 18, borderRadius: 9,
    borderBottomWidth: 3, borderBottomColor: 'rgba(0,0,0,0.3)', zIndex: 2,
  },
  chip: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  chipText: { fontFamily: FONT.heavy, letterSpacing: 1.1, color: COLORS.ink },
  bubbleTitle: { fontFamily: FONT.display, color: COLORS.ink },
  barOuter: { height: 8, borderRadius: 4, backgroundColor: COLORS.track, overflow: 'hidden' },
  barInner: { height: '100%', borderRadius: 4 },
  bubbleMeta: { fontFamily: FONT.heavy, color: COLORS.muted },
  bubbleBtn: { borderRadius: 10, borderBottomWidth: 4, alignItems: 'center', justifyContent: 'center' },
  bubbleBtnText: { fontFamily: FONT.heavy, color: COLORS.paper },

  startSign: {
    position: 'absolute', backgroundColor: COLORS.chalkboard, borderWidth: 4, borderColor: COLORS.woodFrame, borderRadius: 6,
    alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-3deg' }], ...paper,
  },
  startText: { fontFamily: FONT.chalk, color: COLORS.chalk, includeFontPadding: false, textAlignVertical: 'center' },
  finish: {
    position: 'absolute', backgroundColor: COLORS.gold, borderColor: COLORS.paper, alignItems: 'center', justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
      default: { elevation: 12 },
    }),
  },
  finishLocked: { backgroundColor: '#C9B48E' },
  finishTag: { position: 'absolute', backgroundColor: COLORS.paper, paddingVertical: 2, transform: [{ rotate: '-6deg' }], ...paper },
  finishTagText: { fontFamily: FONT.chalk, color: COLORS.red },
});