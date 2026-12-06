// mobile/app/(student)/(tabs)/quests.tsx
// Student quests in the café style (Quest List v2 + Quest Map from the canvas).
//   - no app header: a sticky top bar with a back button, the title and the Map | List toggle
//   - List: "To serve" / "Served" tabs, one paper ticket per quest
//       cover polaroid on the left, teacher + due date, title, quest type + points,
//       progress bar whose COLOUR shows the state (gold = in progress, green = done), tasks done / total
//   - Map: QuestMap (plates on a red table runner, labels show only the quest title)
// Sizes scale with the phone width (small phones .. tablets) and all motion runs on the native driver.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Image, RefreshControl, StyleSheet, Animated, Easing, Pressable,
  useWindowDimensions, Platform, LayoutChangeEvent,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { refreshClasses, inSelectedClass, useClassScope } from '../../../src/utils/selectedClass';
import { useAuth } from '../../../src/context/AuthContext';
import { useCoachTarget, useScreenTour } from '../../../src/components/CoachTour';
import QuestCover from '../../../src/components/QuestCover';
import { FadeIn, PressableScale, motionReduced } from '../../../src/components/Motion';
import { getMyProgress, getProgressDetail } from '../../../src/api/assignments';
import { QuestProgress, QuestProgressDetail } from '../../../src/types/assignments';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import { QUEST_MAP_ENABLED } from '../../../src/config/features';
import CafeLoader from '../../../src/components/CafeLoader';
import { COLORS, FONT } from '../../../src/theme/theme';

// The map needs react-native-svg (development build), so it is only loaded when the flag is on,
// and if anything about it fails the screen falls back to the list.
let QuestMapView: React.ComponentType<any> | null = null;
if (QUEST_MAP_ENABLED) {
  try {
    QuestMapView = require('../../../src/components/QuestMap').default;
  } catch {
    QuestMapView = null;
  }
}

class MapBoundary extends React.Component<{ onFail: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const BG = require('../../../assets/images/home-bg4.jpg'); // same café picture as Home
const BG_RATIO = (() => {
  const a = Image.resolveAssetSource(BG);
  return a && a.width ? a.height / a.width : 16 / 9;
})();

const MAX_CONTENT_W = 560;

type StatusKey = 'in_progress' | 'completed' | 'not_started';
type Tab = 'serve' | 'served';

function statusOf(p: QuestProgress): StatusKey {
  if (p.completed_at || p.percent_complete >= 100) return 'completed';
  if (p.percent_complete > 0 || p.step_completions.length > 0) return 'in_progress';
  return 'not_started';
}

const isServed = (p: QuestProgress) => statusOf(p) === 'completed' && p.review_status !== 'resubmit';

function modeLabel(mode: string) {
  const m = (mode || '').toLowerCase();
  if (m.includes('group')) return 'Group Quest';
  if (m.includes('solo') || m.includes('individual')) return 'Solo Quest';
  return m ? `${m.charAt(0).toUpperCase()}${m.slice(1)} Quest` : 'Quest';
}

function startOfDay(d: Date) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

/** Due date chip: words + whether it should look urgent. */
function dueInfo(due: string | null | undefined, now: Date): { text: string; urgent: boolean } | null {
  if (!due) return null;
  const d = new Date(due);
  if (isNaN(d.getTime())) return null;
  const days = Math.round((startOfDay(d) - startOfDay(now)) / 86400000);
  if (days < 0) return { text: 'Overdue', urgent: true };
  if (days === 0) return { text: 'Due today', urgent: true };
  if (days === 1) return { text: 'Due tomorrow', urgent: true };
  return { text: `Due ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`, urgent: false };
}

// ---------------------------------------------------------------- Map | List toggle (sliding pill)
function ViewToggle({ value, onChange, k }: { value: 'map' | 'list'; onChange: (v: 'map' | 'list') => void; k: number }) {
  const target = useCoachTarget();
  const BTN_W = Math.round(64 * k);
  const H = Math.max(36, Math.round(38 * k));
  const x = useRef(new Animated.Value(value === 'map' ? 0 : 1)).current;
  useEffect(() => {
    const to = value === 'map' ? 0 : 1;
    if (motionReduced()) { x.setValue(to); return; }
    Animated.spring(x, { toValue: to, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
  }, [value, x]);
  return (
    <View style={[toggleStyles.wrap, { height: H + 6, borderRadius: (H + 6) / 2 }]} {...target('quests-toggle')}>
      <Animated.View
        style={[toggleStyles.thumb, {
          width: BTN_W, height: H, borderRadius: H / 2,
          transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, BTN_W] }) }],
        }]}
      />
      {(['map', 'list'] as const).map((v) => (
        <Pressable
          key={v}
          onPress={() => onChange(v)}
          style={[toggleStyles.btn, { width: BTN_W, height: H }]}
          accessibilityRole="button"
          accessibilityState={{ selected: value === v }}
          accessibilityLabel={v === 'map' ? 'Map view' : 'List view'}
          hitSlop={4}
        >
          <Ionicons name={v === 'map' ? 'map' : 'list'} size={Math.round(14 * k)} color={value === v ? COLORS.paper : COLORS.body} />
          <Text style={[toggleStyles.text, { fontSize: Math.round(13 * k), color: value === v ? COLORS.paper : COLORS.body }]}>
            {v === 'map' ? 'Map' : 'List'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- To serve | Served tabs
function ServeTabs({ value, onChange, counts, k, width }: {
  value: Tab; onChange: (t: Tab) => void; counts: Record<Tab, number>; k: number; width: number;
}) {
  const [innerW, setInnerW] = useState(0); // inside the frame + padding, measured so the red pill fits exactly
  const half = innerW / 2;
  const x = useRef(new Animated.Value(value === 'serve' ? 0 : 1)).current;
  useEffect(() => {
    const to = value === 'serve' ? 0 : 1;
    if (motionReduced()) { x.setValue(to); return; }
    Animated.spring(x, { toValue: to, useNativeDriver: true, speed: 18, bounciness: 5 }).start();
  }, [value, x]);
  const H = Math.max(44, Math.round(46 * k));
  return (
    <View style={tabStyles.wrap}>
      <View style={tabStyles.inner} onLayout={(e) => setInnerW(e.nativeEvent.layout.width)}>
      {half > 0 ? (
        <Animated.View
          style={[tabStyles.thumb, {
            width: half, height: H,
            transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, half] }) }],
          }]}
        />
      ) : null}
      {(['serve', 'served'] as const).map((t) => {
        const on = value === t;
        return (
          <Pressable
            key={t}
            onPress={() => onChange(t)}
            style={[tabStyles.btn, { height: H }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text style={[tabStyles.text, { fontSize: Math.round(15 * k), lineHeight: Math.round(20 * k), color: on ? COLORS.paper : COLORS.chalk }]} numberOfLines={1} adjustsFontSizeToFit>
              {t === 'serve' ? 'To serve' : 'Served'}
            </Text>
            <View style={[tabStyles.count, { backgroundColor: on ? COLORS.goldLight : 'rgba(246,233,210,0.18)' }]}>
              <Text style={[tabStyles.countText, { fontSize: Math.round(12 * k), color: on ? COLORS.ink : COLORS.chalk }]}>{counts[t]}</Text>
            </View>
          </Pressable>
        );
      })}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- one quest ticket
function QuestTicket({ item, detail, teacher, k, index, onPress, now }: {
  item: QuestProgress; detail?: QuestProgressDetail; teacher: string; k: number; index: number;
  onPress: () => void; now: Date;
}) {
  const s = (v: number) => Math.round(v * k);
  const status = statusOf(item);
  const done = status === 'completed';
  const pct = Math.max(0, Math.min(100, Math.round(item.percent_complete)));
  const total = detail?.steps?.length || item.total_steps || 0;
  const finished = detail?.steps
    ? detail.steps.filter((st) => st.status === 'completed').length
    : Math.round((pct / 100) * total);
  const served = isServed(item);
  const due = served ? null : dueInfo(detail?.due_date, now);
  const tilt = index % 2 ? '0.6deg' : '-0.6deg';
  const coverW = s(96);
  const resubmit = item.review_status === 'resubmit';

  // progress bar grows to its value (scaleX on the native driver)
  const grow = useRef(new Animated.Value(motionReduced() ? 1 : 0)).current;
  useEffect(() => {
    if (motionReduced()) { grow.setValue(1); return; }
    Animated.timing(grow, { toValue: 1, duration: 700, delay: 120 + Math.min(index, 6) * 60, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [grow, index]);
  const [barW, setBarW] = useState(0);

  const chip = served
    ? { text: item.review_status === 'reviewed' ? 'Reviewed' : item.review_status === 'waiting' ? 'Waiting review' : 'Served', bg: COLORS.green, fg: COLORS.paper }
    : resubmit
      ? { text: 'Redo asked', bg: COLORS.red, fg: COLORS.paper }
      : due
        ? { text: due.text, bg: due.urgent ? COLORS.red : COLORS.paperInset, fg: due.urgent ? COLORS.paper : COLORS.body }
        : null;

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${item.quest_title}. ${modeLabel(item.quest_mode)}. ${pct}% done${chip ? `. ${chip.text}` : ''}`}
      style={[styles.ticket, { padding: s(12), gap: s(12), transform: [{ rotate: tilt }] }]}
    >
      <View style={[styles.pin, { left: '50%', marginLeft: -s(8), width: s(16), height: s(16), borderRadius: s(8) }]} />

      {/* cover polaroid */}
      <View style={[styles.polaroid, { width: coverW + s(10), padding: s(5), paddingBottom: s(14), transform: [{ rotate: index % 2 ? '-2deg' : '2deg' }] }]}>
        <QuestCover url={item.quest_cover_image_url} style={{ width: coverW, height: coverW, borderRadius: 2 }} iconSize={s(34)} />
        {done ? (
          <View style={[styles.doneStamp, { width: s(28), height: s(28), borderRadius: s(14), right: -s(6), top: -s(6) }]}>
            <Ionicons name="checkmark" size={s(16)} color={COLORS.paper} />
          </View>
        ) : null}
      </View>

      {/* details */}
      <View style={{ flex: 1, minWidth: 0, gap: s(5) }}>
        <View style={styles.metaRow}>
          <Text style={[styles.teacher, { fontSize: s(11) }]} numberOfLines={1}>{teacher ? teacher.toUpperCase() : 'YOUR TEACHER'}</Text>
          {chip ? (
            <View style={[styles.chip, { backgroundColor: chip.bg, paddingHorizontal: s(8) }]}>
              <Text style={[styles.chipText, { fontSize: s(10), color: chip.fg }]} numberOfLines={1}>{chip.text}</Text>
            </View>
          ) : null}
        </View>

        <Text style={[styles.title, { fontSize: s(18), lineHeight: s(22) }]} numberOfLines={2}>{item.quest_title}</Text>

        <Text style={[styles.mode, { fontSize: s(12) }]} numberOfLines={1}>
          {modeLabel(item.quest_mode)}
          {item.points_earned > 0 ? <Text style={styles.points}>{`  ·  ${item.points_earned} pts`}</Text> : null}
        </Text>

        <View style={[styles.barOuter, { height: s(9), marginTop: s(3) }]} onLayout={(e: LayoutChangeEvent) => setBarW(e.nativeEvent.layout.width)}>
          {barW > 0 ? (
            <Animated.View
              style={[styles.barInner, {
                width: barW,
                backgroundColor: done ? COLORS.greenBright : COLORS.gold,
                transform: [
                  { translateX: -barW / 2 },
                  { scaleX: Animated.multiply(grow, pct / 100) as any },
                  { translateX: barW / 2 },
                ],
              }]}
            />
          ) : null}
        </View>
        <View style={styles.metaRow}>
          <Text style={[styles.tasks, { fontSize: s(12) }]}>
            {total > 0 ? `${finished}/${total} tasks` : `${pct}%`}
          </Text>
          <Ionicons name="chevron-forward" size={s(16)} color={COLORS.faint} />
        </View>
      </View>
    </PressableScale>
  );
}

// ---------------------------------------------------------------- screen
export default function StudentQuests() {
  const router = useRouter();
  useScreenTour('student-quests');
  const { user } = useAuth();
  const scope = useClassScope();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.22));
  const s = (v: number) => Math.round(v * k);
  const pad = s(18);

  const [progress, setProgress] = useState<QuestProgress[]>([]);
  const [details, setDetails] = useState<Record<number, QuestProgressDetail>>({});
  const [tab, setTab] = useState<Tab>('serve');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<'map' | 'list'>(QuestMapView ? 'map' : 'list');
  const [mapFailed, setMapFailed] = useState(false);
  const [headerH, setHeaderH] = useState(s(64) + insets.top);
  const [now, setNow] = useState(() => new Date());

  // Due dates and task counts come from each quest's detail (fetched in the background, a few at a time)
  const fetchDetails = useCallback(async (items: QuestProgress[]) => {
    const queue = [...items];
    const worker = async () => {
      while (queue.length) {
        const p = queue.shift()!;
        try {
          const d = await getProgressDetail(p.id);
          setDetails((prev) => ({ ...prev, [p.id]: d }));
        } catch {
          // the ticket just shows without a due date
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }, []);

  const load = useCallback(async () => {
    setError('');
    try {
      const [, progressData] = await Promise.all([refreshClasses(user!.id), getMyProgress()]);
      setProgress(progressData);
      setNow(new Date());
      fetchDetails(progressData);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not load your quests.');
    }
  }, [user?.id, fetchDetails]);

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

  const classProgress = useMemo(() => progress.filter((p) => inSelectedClass(scope, p.group)), [progress, scope]);

  const teacherFor = useCallback((groupId: number) => {
    const classId = scope.groupClass[groupId];
    const c = scope.classes.find((x) => x.id === classId);
    return c ? (c.teacher.name || c.teacher.username || '') : '';
  }, [scope]);

  const lists = useMemo(() => {
    const dueTime = (p: QuestProgress) => {
      const d = details[p.id]?.due_date;
      const t = d ? new Date(d).getTime() : NaN;
      return isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
    };
    const serve = classProgress.filter((p) => !isServed(p))
      // redo first, then soonest due, then in assignment order
      .sort((a, b) =>
        (Number(b.review_status === 'resubmit') - Number(a.review_status === 'resubmit'))
        || (dueTime(a) - dueTime(b))
        || (a.quest_assignment - b.quest_assignment));
    const served = classProgress.filter(isServed).sort((a, b) =>
      new Date(b.completed_at || 0).getTime() - new Date(a.completed_at || 0).getTime());
    return { serve, served };
  }, [classProgress, details]);

  const mapAvailable = !!QuestMapView && !mapFailed;
  const showMap = mapAvailable && view === 'map' && classProgress.length > 0;
  const mapEntries = useMemo(
    () => [...classProgress].sort((a, b) => a.quest_assignment - b.quest_assignment).map((item) => ({ item, status: statusOf(item) })),
    [classProgress],
  );

  const open = (item: QuestProgress) => router.push(`/(student)/quest/${item.id}/overview` as any);
  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/(student)/(tabs)/home' as any));

  // sticky bar: its paper backdrop fades in once the list scrolls under it
  const scrollY = useRef(new Animated.Value(0)).current;
  const backdrop = scrollY.interpolate({ inputRange: [0, s(40)], outputRange: [0, 1], extrapolate: 'clamp' });

  const shown = tab === 'serve' ? lists.serve : lists.served;
  const bgH = winW * BG_RATIO;

  const topBar = (
    <View
      style={[styles.topBar, { paddingTop: insets.top + s(8), paddingBottom: s(10) }]}
      onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}
    >
      {!showMap ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.topBarBackdrop, { opacity: backdrop }]} /> : null}
      <View style={[styles.topBarInner, { width: contentW, paddingHorizontal: pad }]}>
        <PressableScale
          onPress={goBack}
          scaleTo={0.9}
          style={[styles.backBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)), borderRadius: Math.max(22, s(22)) }]}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={s(22)} color={COLORS.ink} />
        </PressableScale>
        <Text style={[styles.screenTitle, { fontSize: s(26) }]} numberOfLines={1} adjustsFontSizeToFit>Quests</Text>
        {mapAvailable && classProgress.length > 0 ? <ViewToggle value={view} onChange={setView} k={k} /> : null}
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      {/* fixed café background (does not scroll) */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image source={BG} resizeMode="cover" style={{ position: 'absolute', top: 0, left: 0, width: winW, height: Math.max(bgH, winH) }} />
        <Svg width={winW} height={winH} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="questDim" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#24160E" stopOpacity="0.35" />
              <Stop offset="0.35" stopColor="#24160E" stopOpacity="0.6" />
              <Stop offset="1" stopColor={COLORS.woodFloor} stopOpacity="0.95" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={winW} height={winH} fill="url(#questDim)" />
        </Svg>
      </View>

      {isLoading ? (
        <CafeLoader style={StyleSheet.absoluteFill} />
      ) : showMap && QuestMapView ? (
        <MapBoundary onFail={() => setMapFailed(true)}>
          <QuestMapView
            entries={mapEntries}
            onOpen={open}
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            topInset={headerH}
          />
        </MapBoundary>
      ) : (
        <Animated.ScrollView
          contentContainerStyle={{ paddingTop: headerH + s(6), paddingBottom: NAV_CLEARANCE + s(16), alignItems: 'center' }}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} progressViewOffset={headerH} />
          }
        >
          <View style={{ width: contentW, paddingHorizontal: pad, gap: s(16) }}>
            {error ? (
              <View style={styles.errorBox}><Text style={[styles.errorText, { fontSize: s(13) }]}>{error}</Text></View>
            ) : null}

            <ServeTabs value={tab} onChange={setTab} counts={{ serve: lists.serve.length, served: lists.served.length }} k={k} width={contentW - pad * 2} />

            {shown.length === 0 ? (
              <FadeIn key={`empty-${tab}`} style={[styles.emptyBoard, { padding: s(20) }]}>
                <Text style={[styles.emptyTitle, { fontSize: s(26) }]}>
                  {classProgress.length === 0 ? 'No orders yet' : tab === 'serve' ? 'All orders served!' : 'Nothing served yet'}
                </Text>
                <Text style={[styles.emptySub, { fontSize: s(14) }]}>
                  {classProgress.length === 0
                    ? 'Your teacher hasn’t sent a quest yet. Pull down to check again.'
                    : tab === 'serve'
                      ? 'You finished every quest in this class.'
                      : 'Finished quests will show up here.'}
                </Text>
              </FadeIn>
            ) : (
              <View style={{ gap: s(18), paddingTop: s(6) }}>
                {shown.map((item, idx) => (
                  <FadeIn key={`${tab}-${item.id}`} delay={Math.min(idx, 6) * 60}>
                    <QuestTicket
                      item={item}
                      detail={details[item.id]}
                      teacher={teacherFor(item.group)}
                      k={k}
                      index={idx}
                      now={now}
                      onPress={() => open(item)}
                    />
                  </FadeIn>
                ))}
              </View>
            )}
          </View>
        </Animated.ScrollView>
      )}

      {/* sticky top bar (over both the list and the map) */}
      <View style={styles.topBarWrap} pointerEvents="box-none">{topBar}</View>
    </View>
  );
}

const shadow = (o: number, r: number, y: number, e: number) =>
  Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: o, shadowRadius: r, shadowOffset: { width: 0, height: y } },
    default: { elevation: e },
  }) as object;

const toggleStyles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', padding: 3, backgroundColor: COLORS.paper, ...shadow(0.3, 6, 3, 5) },
  thumb: { position: 'absolute', left: 3, top: 3, backgroundColor: COLORS.red },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  text: { fontFamily: FONT.heavy, includeFontPadding: false, textAlignVertical: 'center' },
});

const tabStyles = StyleSheet.create({
  wrap: {
    padding: 4, borderRadius: 12, backgroundColor: COLORS.chalkboard,
    borderWidth: 3, borderColor: COLORS.woodFrame, ...shadow(0.35, 8, 4, 6),
  },
  inner: { flexDirection: 'row' },
  thumb: { position: 'absolute', left: 0, top: 0, borderRadius: 8, backgroundColor: COLORS.red },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  text: { fontFamily: FONT.heavy, includeFontPadding: false, textAlignVertical: 'center' },
  count: { minWidth: 24, paddingHorizontal: 7, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: FONT.heavy, includeFontPadding: false, textAlignVertical: 'center' },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.woodDark },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  topBarWrap: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 },
  topBar: { alignItems: 'center' },
  topBarBackdrop: { backgroundColor: 'rgba(58,36,24,0.94)', borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.25)' },
  topBarInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: { backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', ...shadow(0.3, 6, 3, 5) },
  screenTitle: { flex: 1, fontFamily: FONT.display, color: COLORS.paper },

  errorBox: { backgroundColor: COLORS.paper, borderRadius: 8, padding: 10, borderLeftWidth: 4, borderLeftColor: COLORS.red },
  errorText: { fontFamily: FONT.bold, color: COLORS.redLabel },

  ticket: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.paper, borderRadius: 4, ...shadow(0.35, 10, 6, 7) },
  pin: { position: 'absolute', top: -7, backgroundColor: COLORS.red, borderBottomWidth: 3, borderBottomColor: COLORS.redShadow, zIndex: 2 },
  polaroid: { backgroundColor: '#FFFDF7', borderRadius: 2, ...shadow(0.25, 4, 2, 3) },
  doneStamp: {
    position: 'absolute', backgroundColor: COLORS.greenBright, borderWidth: 2, borderColor: COLORS.paper,
    alignItems: 'center', justifyContent: 'center',
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  teacher: { flexShrink: 1, fontFamily: FONT.heavy, letterSpacing: 1.1, color: COLORS.label },
  chip: { paddingVertical: 3, borderRadius: 999 },
  chipText: { fontFamily: FONT.heavy, letterSpacing: 0.4 },
  title: { fontFamily: FONT.display, color: COLORS.ink },
  mode: { fontFamily: FONT.bold, color: COLORS.muted },
  points: { fontFamily: FONT.heavy, color: COLORS.goldDark },
  barOuter: { borderRadius: 5, backgroundColor: COLORS.track, overflow: 'hidden' },
  barInner: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 5 },
  tasks: { fontFamily: FONT.heavy, color: COLORS.body },

  emptyBoard: {
    alignItems: 'center', gap: 8, borderRadius: 10, backgroundColor: COLORS.chalkboard,
    borderWidth: 5, borderColor: COLORS.woodFrame, ...shadow(0.35, 10, 6, 7),
  },
  emptyTitle: { fontFamily: FONT.chalk, color: COLORS.chalk, textAlign: 'center' },
  emptySub: { fontFamily: FONT.bold, color: COLORS.chalkMuted, textAlign: 'center' },
});
