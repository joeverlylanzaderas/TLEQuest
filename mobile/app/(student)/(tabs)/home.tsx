// mobile/app/(student)/(tabs)/home.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  StyleSheet,
  LayoutAnimation,
  Platform,
  UIManager,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Image,
  Vibration,
  Alert,
  Animated,
  Easing,
} from 'react-native';
import { Image as CachedImg } from 'expo-image';
import Svg, { Defs, LinearGradient, Stop, Rect, Pattern, Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getClassEnrollments, getClassGroups, joinClass } from '../../../src/api/classrooms';
import { getMyProgress, getProgressDetail, toggleChecklistItem } from '../../../src/api/assignments';
import { getMyRewardSummary } from '../../../src/api/rewards';
import { getUnreadNotifications } from '../../../src/api/notifications';
import { ClassEnrollment, Group } from '../../../src/types/classrooms';
import { QuestProgress, QuestProgressDetail, ProgressStep } from '../../../src/types/assignments';
import { FullUser } from '../../../src/types/accounts';
import KeyboardSafe from '../../../src/components/KeyboardSafe';
import { useCoachTarget, useCoachScroller } from '../../../src/components/CoachTour';
import { Avatar, prefetchAvatars } from '../../../src/components/Avatar';
import { FadeIn, PressableScale, AnimatedBar, CountUp, Pop, motionReduced } from '../../../src/components/Motion';
import { useAuth } from '../../../src/context/AuthContext';
import { refreshClasses, inSelectedClass, useClassScope, selectClass, selectedClassName } from '../../../src/utils/selectedClass';
import { loadProfile, getCachedProfile, peekSavedProfile } from '../../../src/utils/profileStore';
import { thumbUrl } from '../../../src/utils/media';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import CafeLoader from '../../../src/components/CafeLoader';
import { COLORS, AVATAR_PALETTE, FONT, paperShadow } from '../../../src/theme/theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const HOME_BG = require('../../../assets/images/home-bg4.jpg');
const COVER_GUIDE = require('../../../assets/images/covers/cover_table_guide_tile.png');
const COVER_GAME = require('../../../assets/images/covers/cover_table_game_tile.png');
const ratioOf = (src: number, fallback: number) => {
  const a = Image.resolveAssetSource(src);
  return a && a.width ? a.height / a.width : fallback;
};
const HOME_BG_RATIO = ratioOf(HOME_BG, 16 / 9); // height / width
const COVER_ASPECT = 1 / ratioOf(COVER_GUIDE, 3 / 4); // width / height (both covers are 4:3)

const DESIGN_W = 390; // the width the design was drawn at
const DOT_HIT = 32; // each dot's touch area
const DOT_GAP = 4;
const MAX_CONTENT_W = 560; // tablets: content stays this wide, centered
const PIN_COLORS = [COLORS.red, COLORS.goldLight, COLORS.blue, COLORS.green, COLORS.gold];
const POLAROID_TILTS = ['-4deg', '3deg', '-2deg', '4deg', '-3deg', '2deg', '-1deg'];

/* ------------------------------------------------------------------ small pieces */

/**
 * Rings like a real bell while there are unread notifications: it swings from the top
 * (bigger swings first, then smaller ones as it settles), rests, then rings again.
 * Native driver only, so it never stutters; it stays still when the phone asks to reduce motion.
 */
function RingingBell({ ringing, size, color }: { ringing: boolean; size: number; color: string }) {
  const swing = useRef(new Animated.Value(0)).current; // -1 .. 1

  useEffect(() => {
    if (!ringing || motionReduced()) {
      swing.stopAnimation();
      Animated.timing(swing, { toValue: 0, duration: 160, useNativeDriver: true }).start();
      return;
    }
    const to = (v: number, ms: number) =>
      Animated.timing(swing, { toValue: v, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const ring = Animated.sequence([
      to(1, 110), to(-0.85, 160), to(0.65, 150), to(-0.45, 140), to(0.28, 130), to(-0.14, 120), to(0, 110),
      Animated.delay(2200), // rest between rings
    ]);
    const loop = Animated.loop(ring);
    const start = setTimeout(() => loop.start(), 400); // small wait after the screen opens
    return () => {
      clearTimeout(start);
      loop.stop();
      swing.setValue(0);
    };
  }, [ringing, swing]);

  // swing around the top of the bell, not its centre: move the pivot up, rotate, move back
  const half = size / 2;
  return (
    <Animated.View
      style={{
        transform: [
          { translateY: -half },
          { rotate: swing.interpolate({ inputRange: [-1, 1], outputRange: ['-18deg', '18deg'] }) },
          { translateY: half },
        ],
      }}
    >
      <Ionicons name={ringing ? 'notifications' : 'notifications-outline'} size={size} color={color} />
    </Animated.View>
  );
}

/** Greeting from the phone's clock: morning 12:00 AM–11:59 AM, afternoon 12:00 NN–5:59 PM, evening 6:00 PM–11:59 PM. */
function greetingFor(d: Date): string {
  const h = d.getHours(); // 0–23
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Horizontal dashed line (RN can't dash one border side reliably, so this clips a dashed box). */
function Dashed({ color = COLORS.dash, style }: { color?: string; style?: any }) {
  return (
    <View style={[{ height: 2, overflow: 'hidden' }, style]}>
      <View style={{ height: 6, borderWidth: 2, borderColor: color, borderStyle: 'dashed', borderRadius: 1 }} />
    </View>
  );
}

/** Vertical dashed line. */
function VDashed({ color }: { color: string }) {
  return (
    <View style={{ width: 2, alignSelf: 'stretch', overflow: 'hidden' }}>
      <View style={{ width: 6, flex: 1, borderWidth: 2, borderColor: color, borderStyle: 'dashed', borderRadius: 1 }} />
    </View>
  );
}

/** Round pin at the top of a ticket. */
function Pin({ color = COLORS.red, size = 18 }: { color?: string; size?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute', top: -size / 2 - 1, left: '50%', marginLeft: -size / 2, zIndex: 3,
        width: size, height: size, borderRadius: size / 2, backgroundColor: color,
        borderBottomWidth: 3, borderBottomColor: 'rgba(0,0,0,0.3)',
      }}
    />
  );
}

/** Light dotted cork texture. */
function CorkDots() {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Defs>
        <Pattern id="cork" width="7" height="7" patternUnits="userSpaceOnUse">
          <Circle cx="3.5" cy="3.5" r="1.1" fill="rgba(90,55,25,0.28)" />
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#cork)" />
    </Svg>
  );
}

/* ------------------------------------------------------------------ screen */

export default function StudentHome() {
  const router = useRouter();
  const target = useCoachTarget();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const scope = useClassScope();
  const { width: screenWidth } = useWindowDimensions();

  // ---- responsive sizing: everything is drawn for a 390-wide phone and scaled from there
  const contentW = Math.min(screenWidth, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / DESIGN_W, 1.22)); // size factor
  const s = (n: number) => Math.round(n * k); // scaled size
  const pad = s(16);
  const sideGutter = (screenWidth - contentW) / 2; // tablets: empty space on both sides
  const ticketW = Math.round(contentW * (310 / DESIGN_W));
  const ticketGap = s(16);
  const ticketSide = (screenWidth - ticketW) / 2; // the current ticket sits in the middle, neighbours peek
  const snap = ticketW + ticketGap;
  const crewCols = contentW >= 480 ? 6 : 5;

  // the clock, so the greeting and date change on their own (checked every minute)
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  // header data
  const [profile, setProfile] = useState<FullUser | null>(getCachedProfile());
  const [unread, setUnread] = useState(0);
  const [classMenuOpen, setClassMenuOpen] = useState(false);

  const [questIndex, setQuestIndex] = useState(0);
  const deckRef = useRef<ScrollView>(null);
  const deckX = useRef(new Animated.Value(0)).current; // horizontal swipe position of the quest deck
  const pageY = useRef(new Animated.Value(0)).current; // vertical scroll of the page (for the sticky header)
  const pageRef = useRef<any>(null);
  // the guided tour can scroll the scoreboard / quest deck back into view if the student scrolled away
  useCoachScroller(['home-stats', 'home-quest', 'home-practice', 'home-crew'], pageRef, pageY);
  const [headerH, setHeaderH] = useState(0);
  const [classmates, setClassmates] = useState<ClassEnrollment[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupExpanded, setGroupExpanded] = useState(false);

  const [progress, setProgress] = useState<QuestProgress[]>([]);
  const [totals, setTotals] = useState<{ points: number; badges: number } | null>(null);
  const [selectedClassmate, setSelectedClassmate] = useState<ClassEnrollment | null>(null);
  // step data of the quests on the deck, and the step each ticket is showing
  const [details, setDetails] = useState<Record<number, QuestProgressDetail>>({});
  const [viewStep, setViewStep] = useState<Record<number, number>>({});
  const [savingIds, setSavingIds] = useState<number[]>([]);
  const saveQueues = useRef<Record<number, Promise<void>>>({});
  const pendingSaves = useRef<Record<number, number>>({});

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const lastLoadAt = useRef(0);
  const classDataFor = useRef<number | null>(null);

  // join class modal
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  useEffect(() => {
    prefetchAvatars([
      ...classmates.map((c) => c.student.profile_picture),
      ...groups.flatMap((g) => g.members.map((m) => m.student.profile_picture)),
    ]);
  }, [classmates, groups]);

  // cold start: show the profile saved on the phone while the server answers
  useEffect(() => {
    if (profile) return;
    peekSavedProfile().then((p) => { if (p) setProfile((cur) => cur ?? p); });
  }, []);

  const loadHeader = useCallback(async () => {
    try {
      const [p, u] = await Promise.all([loadProfile(), getUnreadNotifications()]);
      setProfile(p);
      setUnread(u.length);
    } catch {
      // decorative: never block the screen because it failed
    }
  }, []);

  const loadClassData = useCallback(async (classId: number | null, force = false) => {
    if (classId === null) {
      setClassmates([]);
      setGroups([]);
      setGroupExpanded(false);
      classDataFor.current = null;
      return;
    }
    if (!force && classDataFor.current === classId) return;
    const [enrollments, groupsData] = await Promise.all([getClassEnrollments(classId), getClassGroups(classId)]);
    classDataFor.current = classId;
    setClassmates(enrollments);
    setGroups(groupsData);
  }, []);

  const loadEverything = useCallback(async (force = false) => {
    setError('');
    try {
      const [snap, progressData, summary] = await Promise.all([
        refreshClasses(user!.id),
        getMyProgress(),
        getMyRewardSummary().catch(() => null),
      ]);
      setProgress(progressData);
      setTotals(summary ? { points: summary.total_points, badges: summary.total_badges } : null);
      lastLoadAt.current = Date.now();
      setIsLoading(false);
      await loadClassData(snap.selectedId, force);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to load dashboard data.');
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, loadClassData]);

  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      loadHeader();
      if (Date.now() - lastLoadAt.current < 20000) return;
      loadEverything();
    }, [loadEverything, loadHeader])
  );

  useEffect(() => {
    if (!isLoading) {
      setGroupExpanded(false);
      setQuestIndex(0);
      deckRef.current?.scrollTo({ x: 0, animated: false });
      loadClassData(scope.selectedId).catch(() => {});
    }
  }, [scope.selectedId]);

  // load the steps of every quest on the deck (the ticket shows its steps and checklist)
  useEffect(() => {
    const todo = progress
      .filter((p) => (!p.completed_at || p.review_status === 'none' || p.review_status === 'resubmit') && details[p.id]?.percent_complete !== p.percent_complete)
      .slice(0, 10);
    if (todo.length === 0) return;
    let alive = true;
    Promise.all(todo.map((p) => getProgressDetail(p.id).catch(() => null))).then((results) => {
      if (!alive) return;
      setDetails((prev) => {
        const next = { ...prev };
        results.forEach((d) => { if (d) next[d.id] = d; });
        return next;
      });
    });
    return () => { alive = false; };
  }, [progress]);

  async function handleRefresh() {
    setIsRefreshing(true);
    await Promise.all([loadEverything(true), loadHeader()]);
    setIsRefreshing(false);
  }

  /* ---------------- quest helpers */

  const openQuest = (q: QuestProgress) => router.push(`/(student)/quest/${q.id}/overview` as any);
  const openStep = (q: QuestProgress, stepId: number) => router.push(`/(student)/quest/${q.id}/step/${stepId}` as any);

  /** The step a ticket shows: the one picked, else the first open one, else the last. */
  function shownStep(d: QuestProgressDetail): ProgressStep | null {
    if (!d.steps.length) return null;
    const picked = viewStep[d.id];
    const st = picked != null ? d.steps.find((x) => x.id === picked) : undefined;
    if (st && st.status !== 'locked') return st;
    return d.steps.find((x) => x.status === 'available') ?? d.steps[d.steps.length - 1];
  }

  function applyDetail(fresh: QuestProgressDetail) {
    setDetails((prev) => ({ ...prev, [fresh.id]: fresh }));
    setProgress((prev) =>
      prev.map((p) =>
        p.id === fresh.id
          ? { ...p, percent_complete: fresh.percent_complete, completed_at: fresh.completed_at, current_step: fresh.current_step }
          : p
      )
    );
  }

  /** Tick / untick on the ticket: show it at once, save in the background in tap order (same as the step screen). */
  function toggleItem(d: QuestProgressDetail, step: ProgressStep, itemId: number) {
    if (step.status !== 'available') return;
    const item = step.checklist_items.find((i) => i.id === itemId);
    if (!item) return;
    const next = !item.is_checked;
    Vibration.vibrate(next ? 14 : 8);

    setDetails((prev) => {
      const cur = prev[d.id];
      if (!cur) return prev;
      return {
        ...prev,
        [d.id]: {
          ...cur,
          steps: cur.steps.map((x) =>
            x.id !== step.id ? x : { ...x, checklist_items: x.checklist_items.map((i) => (i.id === itemId ? { ...i, is_checked: next } : i)) }
          ),
        },
      };
    });
    setSavingIds((ids) => (ids.includes(itemId) ? ids : [...ids, itemId]));
    pendingSaves.current[d.id] = (pendingSaves.current[d.id] ?? 0) + 1;

    const prevQueue = saveQueues.current[d.id] ?? Promise.resolve();
    saveQueues.current[d.id] = prevQueue.then(async () => {
      try {
        const fresh = await toggleChecklistItem(d.id, step.id, itemId, next);
        if (pendingSaves.current[d.id] === 1) applyDetail(fresh); // only the LAST pending tap takes the server copy
      } catch (e: any) {
        Alert.alert('Error', e?.response?.data?.detail || 'Could not save that. Please try again.');
        try { applyDetail(await getProgressDetail(d.id)); } catch {}
      } finally {
        pendingSaves.current[d.id] -= 1;
        setSavingIds((ids) => ids.filter((x) => x !== itemId));
      }
    });
  }

  /* ---------------- class + group helpers */

  const classmateName = (c: ClassEnrollment) => c.student.first_name || c.student.username;

  function findGroupNumberFor(studentId: number): number | null {
    const g = groups.find((x) => x.members.some((m) => m.student.id === studentId));
    return g ? g.group_number : null;
  }

  function toggleGroupDrawer() {
    if (!motionReduced()) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setGroupExpanded((v) => !v);
  }

  async function handleJoinClass() {
    const code = inviteCodeInput.trim().toUpperCase();
    if (!code) {
      setJoinError('Please enter an invite code.');
      return;
    }
    setJoinError('');
    setIsJoining(true);
    try {
      await joinClass(code);
      setInviteCodeInput('');
      setShowJoinModal(false);
      await loadEverything(true);
    } catch (e: any) {
      setJoinError(e?.response?.data?.detail || e?.response?.data?.non_field_errors?.[0] || 'Could not join class. Check the code and try again.');
    } finally {
      setIsJoining(false);
    }
  }

  if (isLoading) {
    return <CafeLoader />;
  }

  /* ---------------- derived values */

  const classProgress = progress.filter((p) => inSelectedClass(scope, p.group));
  const deck = classProgress.filter((p) => !p.completed_at || p.review_status === 'none' || p.review_status === 'resubmit');

  function onDeckScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const idx = Math.round(e.nativeEvent.contentOffset.x / snap);
    setQuestIndex(Math.max(0, Math.min(idx, deck.length - 1)));
  }
  function goToTicket(i: number) {
    deckRef.current?.scrollTo({ x: i * snap, animated: !motionReduced() });
    setQuestIndex(i);
  }

  const totalPoints = totals ? totals.points : progress.reduce((sum, p) => sum + (p.points_earned || 0), 0);
  const totalBadges = totals ? totals.badges : progress.filter((p) => p.badge_earned).length;
  const doneCount = classProgress.filter((p) => p.completed_at).length;

  const myGroup = user ? groups.find((g) => g.members.some((m) => m.student.id === user.id)) : undefined;
  const iAmLeader = !!myGroup && myGroup.leader?.id === user?.id;
  const myGroupLabel = myGroup
    ? myGroup.group_name && myGroup.group_name !== `Group ${myGroup.group_number}`
      ? `Group ${myGroup.group_number} · ${myGroup.group_name}`
      : `Group ${myGroup.group_number}`
    : '';

  const firstName = profile?.profile.first_name || profile?.username || user?.username || '';
  const today = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const greeting = greetingFor(now);
  const className = scope.classes.length ? selectedClassName(scope) : 'No class yet';
  const avatarPic = profile?.profile.profile_picture;
  const modalW = Math.min(screenWidth - 32, 340);
  const bgH = screenWidth * HOME_BG_RATIO; // whole picture, full width

  // crew grid: column width from the corkboard's inner width
  const corkInner = contentW - pad * 2 - s(7) * 2 - s(12) * 2;
  const crewGap = s(6);
  const crewItemW = Math.floor((corkInner - crewGap * (crewCols - 1)) / crewCols);

  /* ---------------- one quest ticket (v3) */

  function renderTicket(q: QuestProgress, index: number) {
    // fade / tilt / shrink follow the finger (native driver), so the swipe feels continuous
    const range = [(index - 1) * snap, index * snap, (index + 1) * snap];
    const motion = {
      opacity: deckX.interpolate({ inputRange: range, outputRange: [0.72, 1, 0.72], extrapolate: 'clamp' }),
      transform: [
        { scale: deckX.interpolate({ inputRange: range, outputRange: [0.96, 1, 0.96], extrapolate: 'clamp' }) },
        { rotate: deckX.interpolate({ inputRange: range, outputRange: ['0.6deg', '-1deg', '0.6deg'], extrapolate: 'clamp' }) },
      ],
    };
    const d = details[q.id];
    const step = d ? shownStep(d) : null;
    const resubmit = q.review_status === 'resubmit';
    const finished = !!q.completed_at && !resubmit;

    const tag = resubmit ? 'FIX & RESUBMIT' : index === 0 ? 'CURRENT QUEST' : q.percent_complete > 0 ? 'IN PROGRESS' : 'NEW';
    const tagBg = resubmit ? COLORS.red : index === 0 ? COLORS.green : q.percent_complete > 0 ? COLORS.goldDark : COLORS.red;
    const kind = `${q.quest_mode === 'group' ? 'Group Quest' : 'Solo Quest'}${q.points_earned > 0 ? ` · ${q.points_earned} pts` : ''}`;

    const items = step?.checklist_items ?? [];
    const thisDone = !!step && step.status === 'completed';
    const stepIdx = d && step ? d.steps.findIndex((x) => x.id === step.id) : -1;
    const nextStep = d && stepIdx >= 0 ? d.steps[stepIdx + 1] : undefined;
    const totalTasks = d ? d.steps.reduce((n, x) => n + x.checklist_items.length, 0) : 0;
    const tickedTasks = d ? d.steps.reduce((n, x) => n + x.checklist_items.filter((i) => i.is_checked).length, 0) : 0;

    // bottom button, as in v3: red to move on, green when the quest is done, beige + disabled while boxes are left
    let cta = 'Open quest';
    let ctaKind: 'red' | 'green' | 'off' = 'red';
    let onCta: () => void = () => openQuest(q);
    if (resubmit) {
      cta = 'Fix & resubmit';
    } else if (finished || q.percent_complete >= 100) {
      cta = 'View quest';
      ctaKind = 'green';
    } else if (d && step) {
      if (thisDone && nextStep && nextStep.status !== 'locked') {
        cta = `Go to step ${nextStep.step_order}`;
        onCta = () => setViewStep((v) => ({ ...v, [q.id]: nextStep.id }));
      } else if (step.status === 'available' && (step.is_final_step || items.length === 0)) {
        cta = `Open step ${step.step_order}`;
        onCta = () => openStep(q, step.id);
      } else if (step.status === 'available') {
        cta = nextStep ? `Tick every box to unlock step ${nextStep.step_order}` : 'Tick every box to finish';
        ctaKind = 'off';
      }
    }

    return (
      <Animated.View key={q.id} style={[styles.ticket, paperShadow, { width: ticketW, padding: s(16) }, motion]}>
        <Pin color={COLORS.red} size={s(18)} />

        {/* tag + kind, over a dashed tear line */}
        <View style={styles.rowBetween}>
          <View style={[styles.tag, { backgroundColor: tagBg, paddingHorizontal: s(10) }]}>
            <Text style={[styles.tagText, { fontSize: s(11) }]} numberOfLines={1}>{tag}</Text>
          </View>
          <Text style={[styles.kind, { fontSize: s(12) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{kind}</Text>
        </View>
        <Dashed style={{ marginTop: s(8) }} />

        <TouchableOpacity onPress={() => openQuest(q)} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={`Open ${q.quest_title}`}>
          <Text style={[styles.ticketTitle, { fontSize: s(21), lineHeight: s(25), marginVertical: s(10) }]} numberOfLines={2}>{q.quest_title}</Text>
        </TouchableOpacity>

        {resubmit && (
          <View style={[styles.resubmitNote, { padding: s(10) }]}>
            <Ionicons name="refresh-circle" size={s(16)} color={COLORS.red} />
            <Text style={[styles.resubmitText, { fontSize: s(13) }]}>Your teacher asked for a redo. Check the feedback and send a new photo.</Text>
          </View>
        )}

        {/* step buttons */}
        {d && d.steps.length > 0 && !resubmit && (
          <View style={[styles.stepRow, { gap: s(6) }]}>
            {d.steps.map((x) => {
              const locked = x.status === 'locked';
              const done = x.status === 'completed';
              const here = step?.id === x.id;
              const fg = here ? COLORS.paper : locked ? '#A08F72' : done ? COLORS.greenDark : COLORS.ink;
              return (
                <TouchableOpacity
                  key={x.id}
                  disabled={locked}
                  onPress={() => setViewStep((v) => ({ ...v, [q.id]: x.id }))}
                  style={[
                    styles.stepBtn,
                    { height: s(36) },
                    done && styles.stepBtnDone,
                    locked && styles.stepBtnLocked,
                    here && styles.stepBtnHere,
                  ]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: here, disabled: locked }}
                  accessibilityLabel={`Step ${x.step_order}: ${x.title}${locked ? ', locked' : done ? ', done' : ''}`}
                >
                  {locked && <Ionicons name="lock-closed" size={s(13)} color={fg} />}
                  {done && !here && <Ionicons name="checkmark" size={s(14)} color={fg} />}
                  <Text style={[styles.stepBtnText, { fontSize: s(14), color: fg }]}>{x.step_order}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* open step + checklist */}
        {d && step && !resubmit && (
          <View>
            <Text style={[styles.stepOf, { fontSize: s(12), marginTop: s(14) }]}>STEP {step.step_order} OF {d.steps.length}</Text>
            <Text style={[styles.stepTitle, { fontSize: s(17) }]} numberOfLines={2}>{step.title}</Text>
            {items.map((it) => {
              const editable = step.status === 'available';
              return (
                <TouchableOpacity
                  key={it.id}
                  onPress={() => toggleItem(d, step, it.id)}
                  disabled={!editable}
                  style={[styles.checkRow, { minHeight: Math.max(44, s(40)) }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: it.is_checked, disabled: !editable }}
                >
                  <View style={[styles.box, { width: s(22), height: s(22) }, it.is_checked && styles.boxOn]}>
                    {it.is_checked && <Pop><Ionicons name="checkmark" size={s(14)} color={COLORS.paper} /></Pop>}
                  </View>
                  <Text style={[styles.checkText, { fontSize: s(14), lineHeight: s(19) }, it.is_checked && styles.checkTextOn]}>{it.checklist_text}</Text>
                  {savingIds.includes(it.id) && <ActivityIndicator size="small" color={COLORS.red} />}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* progress */}
        <View style={[styles.progressRow, { marginTop: s(10) }]}>
          <AnimatedBar percent={q.percent_complete} trackStyle={styles.track} fillStyle={styles.fill} delay={250} />
          <Text style={[styles.progressText, { fontSize: s(12) }]}>
            {d && totalTasks ? `${tickedTasks}/${totalTasks} tasks` : `${q.percent_complete}%`}
          </Text>
        </View>

        <TouchableOpacity
          disabled={ctaKind === 'off'}
          onPress={onCta}
          activeOpacity={0.86}
          style={[
            styles.cta,
            { minHeight: Math.max(48, s(48)), marginTop: s(12) },
            ctaKind === 'red' && styles.ctaRed,
            ctaKind === 'green' && styles.ctaGreen,
            ctaKind === 'off' && styles.ctaOff,
          ]}
          accessibilityRole="button"
        >
          <Text
            style={[styles.ctaText, { fontSize: s(15) }, ctaKind === 'off' && { color: COLORS.label }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {cta}
          </Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  /* ---------------- render */

  return (
    <View style={styles.screen}>
      {/* background: the WHOLE home-bg picture at full width. It stays still (fixed); the page scrolls over it. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: screenWidth, height: bgH }}>
        <Image source={HOME_BG} style={{ width: screenWidth, height: bgH }} resizeMode="contain" />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="homeDim" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#24160E" stopOpacity="0.1" />
              <Stop offset="0.45" stopColor="#24160E" stopOpacity="0.3" />
              <Stop offset="1" stopColor={COLORS.woodDark} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#homeDim)" />
        </Svg>
      </View>

      <Animated.ScrollView
        ref={pageRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: NAV_CLEARANCE }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: pageY } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} progressViewOffset={headerH} />
        }
      >
        <View style={{ paddingTop: (headerH || insets.top + s(64)) - s(10), paddingHorizontal: sideGutter + pad }}>
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {/* ---------- chalkboard: welcome, date, scoreboard */}
          <FadeIn delay={60}>
            <View
              accessible
              accessibilityLabel={`Points ${totalPoints}, badges ${totalBadges}, quests done ${doneCount}`}
              style={[styles.chalkboard, paperShadow, { marginTop: s(18), borderWidth: s(6), paddingHorizontal: s(14), paddingTop: s(12), paddingBottom: s(14) }]}
              {...target('home-stats')}
            >
              <View style={styles.chalkTop}>
                <Text style={[styles.chalkWelcome, { fontSize: s(26), lineHeight: s(30) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {greeting}{firstName ? `, ${firstName}` : ''}!
                </Text>
                <Text style={[styles.chalkDate, { fontSize: s(18) }]} numberOfLines={1}>{today}</Text>
              </View>
              <Dashed color="rgba(246,233,210,0.35)" style={{ marginTop: s(10), marginBottom: s(8) }} />
              <View style={styles.statsRow}>
                <View style={styles.stat}>
                  <Text style={[styles.statLabel, { fontSize: s(11) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>POINTS</Text>
                  <CountUp value={totalPoints} style={[styles.statValue, { fontSize: s(36), lineHeight: s(42), color: COLORS.goldLight }]} delay={200} />
                </View>
                <VDashed color="rgba(246,233,210,0.3)" />
                <View style={styles.stat}>
                  <Text style={[styles.statLabel, { fontSize: s(11) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>BADGES</Text>
                  <CountUp value={totalBadges} style={[styles.statValue, { fontSize: s(36), lineHeight: s(42), color: COLORS.chalkPink }]} delay={280} />
                </View>
                <VDashed color="rgba(246,233,210,0.3)" />
                <View style={styles.stat}>
                  <Text style={[styles.statLabel, { fontSize: s(11) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>DONE</Text>
                  <CountUp value={doneCount} style={[styles.statValue, { fontSize: s(36), lineHeight: s(42), color: COLORS.chalkMint }]} delay={360} />
                </View>
              </View>
            </View>
          </FadeIn>

          {/* ---------- no class yet */}
          {scope.classes.length === 0 && (
            <FadeIn delay={120}>
              <PressableScale style={[styles.paperCard, paperShadow, { marginTop: s(24), padding: s(20) }]} onPress={() => setShowJoinModal(true)}>
                <Pin />
                <Text style={[styles.emptyTitle, { fontSize: s(19) }]}>No class joined yet</Text>
                <Text style={[styles.emptySub, { fontSize: s(14) }]}>Enter your teacher's invite code to unlock quests and your kitchen crew.</Text>
                <View style={[styles.cta, styles.ctaRed, { alignSelf: 'stretch', minHeight: 48, marginTop: s(12) }]}>
                  <Text style={[styles.ctaText, { fontSize: s(15) }]}>Join a class</Text>
                </View>
              </PressableScale>
            </FadeIn>
          )}

          {/* ---------- quest deck heading */}
          {scope.classes.length > 0 && (
            <View style={[styles.rowBetween, { marginTop: s(24) }]}>
              <Text style={[styles.deckTitle, { fontSize: s(20) }]} accessibilityRole="header">Quest deck</Text>
              {deck.length > 0 && (
                <TouchableOpacity
                  onPress={() => router.navigate('/(student)/(tabs)/quests' as any)}
                  style={[styles.activePill, { paddingHorizontal: s(12), minHeight: 32 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${deck.length} active quests. Open quests`}
                >
                  <Text style={[styles.activePillText, { fontSize: s(13) }]}>{deck.length} active</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {/* ---------- quest deck: tickets (full width so neighbours peek on both sides) */}
        {scope.classes.length > 0 && (
          <FadeIn delay={140}>
            {deck.length > 0 ? (
              <View {...target('home-quest')}>
                <Animated.ScrollView
                  ref={deckRef as any}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={snap}
                  decelerationRate="fast"
                  disableIntervalMomentum
                  onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: deckX } } }], { useNativeDriver: true })}
                  scrollEventThrottle={16}
                  onMomentumScrollEnd={onDeckScrollEnd}
                  contentContainerStyle={{ paddingHorizontal: ticketSide, paddingTop: s(22), paddingBottom: s(14), gap: ticketGap, alignItems: 'flex-start' }}
                >
                  {deck.map((q, i) => renderTicket(q, i))}
                </Animated.ScrollView>
                {deck.length > 1 && (
                  <View style={styles.dotsRow}>
                    {/* the gold pill slides with the swipe itself */}
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.dotOn,
                        {
                          transform: [{
                            translateX: deckX.interpolate({
                              inputRange: [0, (deck.length - 1) * snap],
                              outputRange: [0, (deck.length - 1) * (DOT_HIT + DOT_GAP)],
                              extrapolate: 'clamp',
                            }),
                          }],
                        },
                      ]}
                    />
                    {deck.map((q, i) => (
                      <TouchableOpacity
                        key={q.id}
                        onPress={() => goToTicket(i)}
                        style={styles.dotHit}
                        accessibilityRole="button"
                        accessibilityLabel={`Show quest ${i + 1}: ${q.quest_title}`}
                        accessibilityState={{ selected: i === questIndex }}
                      >
                        <View style={styles.dot} />
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            ) : (
              <View style={{ paddingHorizontal: sideGutter + pad }}>
                <View style={[styles.paperCard, paperShadow, { marginTop: s(22), padding: s(20) }]}>
                  <Pin color={COLORS.green} />
                  <Ionicons name="trophy" size={s(26)} color={COLORS.gold} />
                  <Text style={[styles.emptyTitle, { fontSize: s(19) }]}>{classProgress.length > 0 ? 'All orders served!' : 'No orders yet'}</Text>
                  <Text style={[styles.emptySub, { fontSize: s(14) }]}>
                    {classProgress.length > 0 ? 'You finished every active quest in this class.' : 'Your teacher hasn’t sent a quest yet. Pull down to check again.'}
                  </Text>
                </View>
              </View>
            )}
          </FadeIn>
        )}

        <View style={{ paddingHorizontal: sideGutter + pad }}>
          {/* ---------- practice kitchen */}
          <FadeIn delay={200}>
            <View style={{ marginTop: s(20) }} {...target('home-practice')}>
              <View style={styles.rowBetween}>
                <View style={[styles.sign, { paddingHorizontal: s(12), paddingVertical: s(6), gap: s(10), transform: [{ rotate: '-1.5deg' }] }]}>
                  <View style={styles.nail} />
                  <Text style={[styles.signText, { fontSize: s(19) }]} accessibilityRole="header">Practice kitchen</Text>
                  <View style={styles.nail} />
                </View>
              </View>

              <View style={[styles.row, { gap: s(14), marginTop: s(18), alignItems: 'flex-start' }]}>
                {/* recipe card */}
                <PressableScale
                  containerStyle={{ flex: 1 }}
                  style={[styles.recipeCard, paperShadow, { padding: s(10), paddingTop: s(14) }]}
                  onPress={() => router.push('/(student)/table-guide' as any)}
                  accessibilityRole="button"
                  accessibilityLabel="Table Setting Guide. Learn the names of wares and utensils"
                >
                  <View style={[styles.tape, { width: s(64), height: s(18), marginLeft: -s(32) }]} pointerEvents="none" />
                  <Text style={[styles.recipeLabel, { fontSize: s(10) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>GUIDE</Text>
                  <View style={[styles.illus, { aspectRatio: COVER_ASPECT }]}>
                    <Image source={COVER_GUIDE} style={styles.illusImg} resizeMode="contain" />
                  </View>
                  <Text style={[styles.learnTitle, { fontSize: s(17), lineHeight: s(20), marginTop: s(10) }]}>Table Setting Guide</Text>
                  <Text style={[styles.learnSub, { fontSize: s(13), lineHeight: s(17) }]}>Learn the names of wares and utensils</Text>
                  <View style={[styles.row, { marginTop: s(8), gap: 2 }]}>
                    <Text style={[styles.linkText, { fontSize: s(13), color: COLORS.red }]}>Open guide</Text>
                    <Ionicons name="chevron-forward" size={s(14)} color={COLORS.red} />
                  </View>
                </PressableScale>

                {/* chalkboard game card */}
                <PressableScale
                  containerStyle={{ flex: 1 }}
                  style={[styles.gameCard, paperShadow, { padding: s(8), paddingTop: s(10), borderWidth: s(5) }]}
                  onPress={() => router.push('/(student)/table-game' as any)}
                  accessibilityRole="button"
                  accessibilityLabel="Table Setting Game. Drag items into the right place"
                >
                  <View
                    pointerEvents="none"
                    style={[styles.playStamp, { width: s(52), height: s(52), borderRadius: s(26), top: -s(14), right: -s(10) }]}
                  >
                    <Text style={[styles.playStampText, { fontSize: s(13) }]}>PLAY</Text>
                  </View>
                  <Text style={[styles.gameLabel, { fontSize: s(10) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>GAME</Text>
                  <View style={[styles.illus, { aspectRatio: COVER_ASPECT }]}>
                    <Image source={COVER_GAME} style={styles.illusImg} resizeMode="contain" />
                  </View>
                  <Text style={[styles.gameTitle, { fontSize: s(23), lineHeight: s(25), marginTop: s(8) }]}>Table Setting Game</Text>
                  <Text style={[styles.gameSub, { fontSize: s(13), lineHeight: s(17) }]}>Drag items into the right place</Text>
                  <View style={[styles.row, { marginTop: s(8), gap: 2 }]}>
                    <Text style={[styles.linkText, { fontSize: s(13), color: COLORS.goldLight }]}>Start a round</Text>
                    <Ionicons name="chevron-forward" size={s(14)} color={COLORS.goldLight} />
                  </View>
                </PressableScale>
              </View>
            </View>
          </FadeIn>

          {/* ---------- kitchen crew */}
          {scope.classes.length > 0 && (
            <FadeIn delay={260}>
              <View style={{ marginTop: s(30) }} {...target('home-crew')}>
                <View style={styles.rowBetween}>
                  <View style={[styles.sign, { paddingHorizontal: s(12), paddingVertical: s(6), gap: s(10), transform: [{ rotate: '1deg' }] }]}>
                    <View style={styles.nail} />
                    <Text style={[styles.signText, { fontSize: s(19) }]} accessibilityRole="header">Kitchen crew</Text>
                    <View style={styles.nail} />
                  </View>
                  <Text style={[styles.chalkNote, { fontSize: s(17) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>your team</Text>
                </View>

                <View style={[styles.cork, paperShadow, { marginTop: s(16), borderWidth: s(7), paddingHorizontal: s(12), paddingTop: s(22), paddingBottom: s(16) }]}>
                  <CorkDots />

                  {/* group ticket */}
                  <View style={styles.groupTicket}>
                    <Pin color={COLORS.green} size={s(16)} />
                    {myGroup ? (
                      <>
                        <TouchableOpacity
                          style={[styles.groupHead, { paddingHorizontal: s(12), paddingTop: s(14), paddingBottom: s(12), gap: s(10) }]}
                          onPress={toggleGroupDrawer}
                          activeOpacity={0.82}
                          accessibilityRole="button"
                          accessibilityState={{ expanded: groupExpanded }}
                        >
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={[styles.groupLabel, { fontSize: s(10) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                              MY GROUP · {myGroup.members.length} {myGroup.members.length === 1 ? 'TEAMMATE' : 'TEAMMATES'}
                            </Text>
                            <Text style={[styles.groupName, { fontSize: s(18) }]} numberOfLines={1}>{myGroupLabel}</Text>
                            <Text style={[styles.groupHint, { fontSize: s(13) }]} numberOfLines={1}>{groupExpanded ? 'Tap to hide' : 'Tap to view members'}</Text>
                          </View>
                          {iAmLeader && (
                            <View style={styles.leaderStamp}>
                              <Text style={[styles.leaderStampText, { fontSize: s(12) }]}>LEADER</Text>
                            </View>
                          )}
                          <View style={[styles.chev, { width: s(36), height: s(36), borderRadius: s(18) }]}>
                            <Ionicons name={groupExpanded ? 'chevron-up' : 'chevron-down'} size={s(16)} color={COLORS.ink} />
                          </View>
                        </TouchableOpacity>
                        {groupExpanded && (
                          <View style={{ paddingHorizontal: s(12), paddingBottom: s(12) }}>
                            <Dashed color={COLORS.divider} style={{ marginBottom: s(10) }} />
                            <View style={styles.membersGrid}>
                              {myGroup.members.map((m, idx) => {
                                const fullName = [m.student.first_name, m.student.last_name].filter(Boolean).join(' ') || m.student.username;
                                const isLeader = myGroup.leader?.id === m.student.id;
                                const isMe = user?.id === m.student.id;
                                return (
                                  <View key={m.id ?? m.student.id} style={[styles.memberCell, { gap: s(8) }]}>
                                    <Avatar picture={m.student.profile_picture} name={fullName} size={s(28)} color={AVATAR_PALETTE[idx % AVATAR_PALETTE.length]} />
                                    <Text style={[styles.memberName, { fontSize: s(14) }]} numberOfLines={1}>
                                      {fullName}{isMe ? ' (you)' : ''}
                                    </Text>
                                    {isLeader && <Text style={[styles.memberLeader, { fontSize: s(11) }]}>Leader</Text>}
                                  </View>
                                );
                              })}
                            </View>
                          </View>
                        )}
                      </>
                    ) : (
                      <View style={[styles.groupHead, { paddingHorizontal: s(12), paddingTop: s(14), paddingBottom: s(12) }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.groupLabel, { fontSize: s(10) }]}>MY GROUP</Text>
                          <Text style={[styles.groupName, { fontSize: s(18) }]}>No group yet</Text>
                          <Text style={[styles.groupHint, { fontSize: s(13) }]}>Your teacher will put you in a group soon.</Text>
                        </View>
                      </View>
                    )}
                  </View>

                  {/* classmates: masking-tape label + polaroid grid */}
                  <View style={[styles.tapeLabel, { marginTop: s(22), paddingHorizontal: s(12) }]}>
                    <Text style={[styles.tapeText, { fontSize: s(20) }]}>Classmates</Text>
                    <Text style={[styles.tapeText, { fontSize: s(18), color: COLORS.red }]}>({classmates.length})</Text>
                  </View>
                  {classmates.length === 0 ? (
                    <Text style={[styles.tapeText, { fontSize: s(18), marginTop: s(12) }]}>No classmates yet.</Text>
                  ) : (
                    <View style={[styles.crewGrid, { marginTop: s(16), columnGap: crewGap, rowGap: s(14) }]}>
                      {classmates.map((c, i) => (
                        <TouchableOpacity
                          key={c.id}
                          onPress={() => setSelectedClassmate(c)}
                          activeOpacity={0.85}
                          style={[styles.polaroid, { width: crewItemW, padding: s(4), paddingBottom: s(3), transform: [{ rotate: POLAROID_TILTS[i % POLAROID_TILTS.length] }] }]}
                          accessibilityRole="button"
                          accessibilityLabel={`Classmate ${classmateName(c)}`}
                        >
                          <View style={[styles.polaroidPin, { backgroundColor: PIN_COLORS[i % PIN_COLORS.length], width: s(12), height: s(12), borderRadius: s(6), top: -s(6), marginLeft: -s(6) }]} />
                          <Avatar
                            picture={c.student.profile_picture}
                            name={classmateName(c)}
                            size={crewItemW - s(8)}
                            color={AVATAR_PALETTE[i % AVATAR_PALETTE.length]}
                            style={{ borderRadius: 1 }}
                          />
                          <Text style={[styles.polaroidName, { fontSize: s(16) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                            {classmateName(c)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            </FadeIn>
          )}
        </View>
      </Animated.ScrollView>

      {/* ---------- sticky header: class switcher, bell, avatar. A wood backdrop fades in once the page scrolls under it. */}
      <View
        style={[styles.stickyHeader, { paddingTop: insets.top + s(10), paddingBottom: s(10), paddingHorizontal: sideGutter + pad }]}
        onLayout={(e) => setHeaderH(Math.round(e.nativeEvent.layout.height))}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.headerBackdrop, { opacity: pageY.interpolate({ inputRange: [0, s(36)], outputRange: [0, 1], extrapolate: 'clamp' }) }]}
        />
          <View style={[styles.rowBetween, { flex: 1 }]}>
            <TouchableOpacity
              style={[styles.classPill, { minHeight: Math.max(44, s(44)), paddingRight: s(14), gap: s(8) }]}
              onPress={() => (scope.classes.length ? setClassMenuOpen(true) : setShowJoinModal(true))}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`My class: ${className}. Tap to switch or join a class`}
            >
              <View style={[styles.classIcon, { width: s(34), height: s(34), borderRadius: s(17) }]}>
                <Ionicons name="restaurant" size={s(17)} color={COLORS.paper} />
              </View>
              <View style={{ flexShrink: 1 }}>
                <Text style={[styles.classLabel, { fontSize: s(10) }]}>MY CLASS</Text>
                <Text style={[styles.className, { fontSize: s(17) }]} numberOfLines={1}>{className}</Text>
              </View>
              <Ionicons name="chevron-down" size={s(14)} color={COLORS.ink} />
            </TouchableOpacity>

            <View style={[styles.row, { gap: s(8), marginLeft: s(8) }]}>
              <View {...target('header-bell')}>
                <TouchableOpacity
                  style={[styles.roundBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)) }]}
                  onPress={() => router.push('/(student)/notifications' as any)}
                  accessibilityRole="button"
                  accessibilityLabel={unread > 0 ? `Notifications, ${unread} new` : 'Notifications'}
                >
                  <RingingBell ringing={unread > 0} size={s(20)} color={COLORS.ink} />
                  {unread > 0 && <View style={styles.bellDot} />}
                </TouchableOpacity>
              </View>
              <View {...target('header-avatar')}>
                <TouchableOpacity
                  onPress={() => router.navigate('/(student)/(tabs)/profile' as any)}
                  accessibilityRole="button"
                  accessibilityLabel="Open my profile"
                >
                  {avatarPic ? (
                    <CachedImg
                      source={{ uri: thumbUrl(avatarPic, 46) ?? avatarPic }}
                      style={[styles.avatar, { width: Math.max(44, s(44)), height: Math.max(44, s(44)) }]}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      recyclingKey={avatarPic}
                    />
                  ) : (
                    <View style={[styles.avatar, styles.avatarEmpty, { width: Math.max(44, s(44)), height: Math.max(44, s(44)) }]}>
                      <Text style={[styles.avatarInitial, { fontSize: s(17) }]}>{(firstName || '?').charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>

      </View>

      {/* ---------- class menu */}
      <Modal visible={classMenuOpen} transparent animationType="fade" onRequestClose={() => setClassMenuOpen(false)}>
        <TouchableOpacity style={styles.menuOverlay} activeOpacity={1} onPress={() => setClassMenuOpen(false)}>
          <View style={[styles.menu, paperShadow, { top: (headerH || insets.top + s(64)) - s(4), left: sideGutter + pad, width: Math.min(s(260), contentW - pad * 2) }]}>
            {scope.classes.map((c) => {
              const on = c.id === scope.selectedId;
              return (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.menuItem, on && styles.menuItemOn]}
                  onPress={() => { selectClass(c.id); setClassMenuOpen(false); }}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.menuText, { fontSize: s(15) }]} numberOfLines={1}>{c.class_name}</Text>
                  {on && <Ionicons name="checkmark" size={s(18)} color={COLORS.green} />}
                </TouchableOpacity>
              );
            })}
            <Dashed color={COLORS.divider} style={{ marginVertical: 6, marginHorizontal: 4 }} />
            <TouchableOpacity style={styles.menuItem} onPress={() => { setClassMenuOpen(false); setShowJoinModal(true); }} accessibilityRole="menuitem">
              <View style={[styles.row, { gap: 8 }]}>
                <Ionicons name="add" size={s(18)} color={COLORS.red} />
                <Text style={[styles.menuText, { fontSize: s(15), color: COLORS.red }]}>Join another class</Text>
              </View>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* ---------- classmate card */}
      <Modal visible={selectedClassmate !== null} transparent animationType="fade" onRequestClose={() => setSelectedClassmate(null)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSelectedClassmate(null)}>
          <TouchableOpacity activeOpacity={1} style={[styles.paperCard, paperShadow, { width: Math.min(modalW, 310), padding: 20 }]}>
            {selectedClassmate && (() => {
              const st = selectedClassmate.student;
              const groupNumber = findGroupNumberFor(st.id);
              const sectionText = st.section && st.section.trim() ? st.section : null;
              return (
                <>
                  <Pin />
                  <Pop style={styles.cmPolaroid}>
                    <Avatar picture={st.profile_picture} name={st.first_name || st.username} size={96} color={COLORS.red} style={{ borderRadius: 1 }} />
                  </Pop>
                  <Text style={styles.cmName} numberOfLines={2}>{[st.first_name, st.last_name].filter(Boolean).join(' ') || st.username}</Text>
                  <Text style={styles.cmUser} numberOfLines={1}>@{st.username}</Text>
                  <View style={styles.cmPills}>
                    <View style={styles.cmPill}>
                      <Ionicons name="people" size={13} color={COLORS.ink} />
                      <Text style={styles.cmPillText}>{groupNumber !== null ? `Group ${groupNumber}` : 'No group yet'}</Text>
                    </View>
                    {sectionText ? (
                      <View style={styles.cmPill}>
                        <Ionicons name="school" size={13} color={COLORS.ink} />
                        <Text style={styles.cmPillText}>{sectionText}</Text>
                      </View>
                    ) : null}
                  </View>
                  <TouchableOpacity style={[styles.cta, styles.ctaRed, { alignSelf: 'stretch', minHeight: 48, marginTop: 16 }]} onPress={() => setSelectedClassmate(null)}>
                    <Text style={styles.ctaText}>Close</Text>
                  </TouchableOpacity>
                </>
              );
            })()}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* ---------- join a class */}
      <Modal visible={showJoinModal} transparent animationType="fade" onRequestClose={() => setShowJoinModal(false)}>
        <KeyboardSafe style={styles.modalOverlay}>
          <View style={[styles.paperCard, paperShadow, { width: modalW, padding: 20, alignItems: 'stretch' }]}>
            <Pin />
            <Text style={[styles.stepOf, { textAlign: 'center' }]}>NEW CLASS</Text>
            <Text style={styles.modalTitle}>Join a class</Text>
            <Text style={styles.modalSub}>Enter the invite code your teacher shared.</Text>
            <TextInput
              style={styles.joinInput}
              placeholder="e.g. K7XQPM"
              placeholderTextColor={COLORS.faint}
              autoCapitalize="characters"
              value={inviteCodeInput}
              onChangeText={setInviteCodeInput}
              accessibilityLabel="Invite code"
            />
            {joinError ? <Text style={styles.joinError}>{joinError}</Text> : null}
            <TouchableOpacity style={[styles.cta, styles.ctaGreen, { minHeight: 48, marginTop: 14 }]} onPress={handleJoinClass} disabled={isJoining}>
              {isJoining ? <ActivityIndicator color={COLORS.paper} /> : <Text style={styles.ctaText}>Join</Text>}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { setShowJoinModal(false); setJoinError(''); setInviteCodeInput(''); }}
              style={{ marginTop: 6, minHeight: 44, justifyContent: 'center' }}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </KeyboardSafe>
      </Modal>
    </View>
  );
}

/* ------------------------------------------------------------------ styles (sizes that scale are set inline with s()) */

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.woodDark },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.woodDark },
  error: { color: COLORS.chalkPink, marginTop: 10, fontSize: 13, fontFamily: FONT.bold },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  // header (sticky)
  stickyHeader: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerBackdrop: {
    ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(58,36,24,0.97)',
    borderBottomWidth: 1, borderBottomColor: 'rgba(246,233,210,0.12)',
    ...Platform.select({ ios: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }, default: { elevation: 6 } }),
  },
  classPill: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.paperLight, borderRadius: 999, paddingLeft: 6, paddingVertical: 4 },
  classIcon: { backgroundColor: COLORS.red, alignItems: 'center', justifyContent: 'center' },
  classLabel: { fontFamily: FONT.heavy, letterSpacing: 1.2, color: COLORS.redLabel },
  className: { fontFamily: FONT.display, color: COLORS.ink },
  roundBtn: { borderRadius: 999, backgroundColor: COLORS.paperLight, alignItems: 'center', justifyContent: 'center' },
  bellDot: { position: 'absolute', top: 9, right: 10, width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.red, borderWidth: 2, borderColor: COLORS.paperLight },
  avatar: { borderRadius: 999, borderWidth: 3, borderColor: COLORS.paperLight },
  avatarEmpty: { backgroundColor: COLORS.gold, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontFamily: FONT.heavy, color: COLORS.ink },

  // chalkboard
  chalkboard: { backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, borderRadius: 8 },
  chalkTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  chalkWelcome: { flexShrink: 1, fontFamily: FONT.chalk, color: COLORS.chalk },
  chalkDate: { fontFamily: FONT.chalk, color: COLORS.goldLight },
  statsRow: { flexDirection: 'row', alignItems: 'stretch' },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  statLabel: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.chalkMuted },
  statValue: { fontFamily: FONT.chalk, marginTop: 2 },

  // quest deck
  deckTitle: {
    fontFamily: FONT.display, color: COLORS.paper,
    textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
  },
  activePill: { backgroundColor: COLORS.goldLight, borderRadius: 999, justifyContent: 'center' },
  activePillText: { fontFamily: FONT.heavy, color: COLORS.ink },

  ticket: { backgroundColor: COLORS.paper, borderRadius: 4 },
  tag: { borderRadius: 999, paddingVertical: 3, flexShrink: 0 },
  tagText: { fontFamily: FONT.heavy, letterSpacing: 1.3, color: COLORS.paper },
  kind: { flexShrink: 1, marginLeft: 8, textAlign: 'right', fontFamily: FONT.heavy, color: COLORS.label },
  ticketTitle: { fontFamily: FONT.display, color: COLORS.ink },
  resubmitNote: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#F7E1DA', borderRadius: 8, marginBottom: 4 },
  resubmitText: { flex: 1, fontFamily: FONT.bold, color: COLORS.redLabel },
  stepRow: { flexDirection: 'row' },
  stepBtn: {
    flex: 1, flexDirection: 'row', gap: 4, borderRadius: 9, borderWidth: 2, borderColor: COLORS.faint,
    alignItems: 'center', justifyContent: 'center',
  },
  stepBtnDone: { backgroundColor: '#DCE7E1', borderColor: COLORS.green },
  stepBtnLocked: { backgroundColor: COLORS.paperInset, borderColor: COLORS.divider },
  stepBtnHere: { backgroundColor: COLORS.red, borderColor: COLORS.red },
  stepBtnText: { fontFamily: FONT.heavy },
  stepOf: { fontFamily: FONT.heavy, fontSize: 12, letterSpacing: 1.4, color: COLORS.redLabel },
  stepTitle: { fontFamily: FONT.heavy, color: COLORS.ink, marginTop: 2, marginBottom: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  box: { borderRadius: 6, borderWidth: 2, borderColor: COLORS.faint, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  checkText: { flex: 1, fontFamily: FONT.bold, color: COLORS.ink },
  checkTextOn: { color: COLORS.faint, textDecorationLine: 'line-through' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: COLORS.track, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: COLORS.green },
  progressText: { fontFamily: FONT.heavy, color: COLORS.muted },
  cta: { borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderBottomWidth: 4 },
  ctaRed: { backgroundColor: COLORS.red, borderBottomColor: COLORS.redShadow },
  ctaGreen: { backgroundColor: COLORS.green, borderBottomColor: COLORS.greenDark },
  ctaOff: { backgroundColor: COLORS.track, borderBottomColor: COLORS.track },
  ctaText: { fontFamily: FONT.heavy, fontSize: 15, color: COLORS.paper },
  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: DOT_GAP, alignSelf: 'center' },
  dotHit: { width: DOT_HIT, height: DOT_HIT, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(251,243,226,0.5)' },
  dotOn: { position: 'absolute', left: (DOT_HIT - 24) / 2, top: (DOT_HIT - 8) / 2, width: 24, height: 8, borderRadius: 4, backgroundColor: COLORS.goldLight, zIndex: 2 },

  paperCard: { backgroundColor: COLORS.paper, borderRadius: 4, alignItems: 'center', gap: 6 },
  emptyTitle: { fontFamily: FONT.display, color: COLORS.ink, textAlign: 'center' },
  emptySub: { fontFamily: FONT.body, color: COLORS.body, textAlign: 'center' },

  // wooden signs
  sign: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.woodSign, borderWidth: 3, borderColor: COLORS.woodSignEdge,
    borderRadius: 6, borderBottomWidth: 6, borderBottomColor: '#2B1A10', flexShrink: 0,
  },
  nail: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#D9B98C' },
  signText: { fontFamily: FONT.display, color: COLORS.paper },
  chalkNote: { flexShrink: 1, marginLeft: 10, textAlign: 'right', fontFamily: FONT.chalk, color: COLORS.goldLight },

  // practice kitchen
  recipeCard: { backgroundColor: COLORS.paper, borderRadius: 3, transform: [{ rotate: '-1.5deg' }] },
  tape: { position: 'absolute', top: -9, left: '50%', backgroundColor: 'rgba(214,120,104,0.75)', transform: [{ rotate: '-4deg' }], zIndex: 2 },
  recipeLabel: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.redLabel, borderBottomWidth: 2, borderBottomColor: COLORS.red, paddingBottom: 4, marginBottom: 8 },
  illus: { width: '100%', borderRadius: 6, overflow: 'hidden', backgroundColor: COLORS.paperInset },
  illusImg: { width: '100%', height: '100%' },
  learnTitle: { fontFamily: FONT.display, color: COLORS.ink },
  learnSub: { fontFamily: FONT.body, color: COLORS.muted, marginTop: 2 },
  linkText: { fontFamily: FONT.heavy },
  gameCard: { backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, borderRadius: 6, transform: [{ rotate: '1.5deg' }] },
  playStamp: {
    position: 'absolute', zIndex: 3, backgroundColor: COLORS.red, borderWidth: 3, borderStyle: 'dashed', borderColor: COLORS.paper,
    alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '14deg' }],
  },
  playStampText: { fontFamily: FONT.heavy, letterSpacing: 1, color: COLORS.paper },
  gameLabel: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.chalkMuted, marginBottom: 8 },
  gameTitle: { fontFamily: FONT.chalk, color: COLORS.chalk },
  gameSub: { fontFamily: FONT.body, color: COLORS.chalkMuted, marginTop: 2 },

  // kitchen crew
  cork: { backgroundColor: COLORS.cork, borderColor: COLORS.woodFrame, borderRadius: 8, overflow: 'visible' },
  groupTicket: {
    backgroundColor: COLORS.paper, borderRadius: 3, transform: [{ rotate: '-1deg' }],
    ...Platform.select({ ios: { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 4 } }, default: { elevation: 4 } }),
  },
  groupHead: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  groupLabel: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.green },
  groupName: { fontFamily: FONT.display, color: COLORS.ink },
  groupHint: { fontFamily: FONT.body, color: COLORS.muted },
  leaderStamp: { borderWidth: 2, borderColor: COLORS.red, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, transform: [{ rotate: '-8deg' }] },
  leaderStampText: { fontFamily: FONT.heavy, letterSpacing: 1.2, color: COLORS.red },
  chev: { backgroundColor: COLORS.paperInset, alignItems: 'center', justifyContent: 'center' },
  membersGrid: { rowGap: 6 },
  memberCell: { width: '100%', flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  memberName: { flex: 1, fontFamily: FONT.bold, color: COLORS.ink },
  memberLeader: { fontFamily: FONT.heavy, color: COLORS.red },
  tapeLabel: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    backgroundColor: 'rgba(243,230,204,0.92)', paddingVertical: 1, transform: [{ rotate: '-2deg' }],
  },
  tapeText: { fontFamily: FONT.chalk, color: COLORS.ink },
  crewGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  polaroid: {
    backgroundColor: '#FFFDF7', alignItems: 'center',
    ...Platform.select({ ios: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 4 } }, default: { elevation: 4 } }),
  },
  polaroidPin: { position: 'absolute', left: '50%', zIndex: 2, borderBottomWidth: 2, borderBottomColor: 'rgba(0,0,0,0.3)' },
  polaroidName: { fontFamily: FONT.chalk, color: COLORS.ink, marginTop: 2, maxWidth: '100%' },

  // class menu
  menuOverlay: { flex: 1, backgroundColor: 'rgba(20,12,8,0.35)' },
  menu: { position: 'absolute', backgroundColor: COLORS.paper, borderRadius: 14, padding: 6 },
  menuItem: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, paddingHorizontal: 12 },
  menuItemOn: { backgroundColor: COLORS.paperInset },
  menuText: { flexShrink: 1, fontFamily: FONT.heavy, color: COLORS.ink },

  // modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(20,12,8,0.6)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modalTitle: { fontFamily: FONT.display, fontSize: 22, color: COLORS.ink, textAlign: 'center', marginTop: 2 },
  modalSub: { fontFamily: FONT.body, fontSize: 14, color: COLORS.body, textAlign: 'center', marginTop: 4, marginBottom: 14 },
  joinInput: {
    borderWidth: 2, borderColor: COLORS.dash, borderRadius: 10, backgroundColor: '#FFFDF7', minHeight: 48,
    paddingHorizontal: 14, fontFamily: FONT.heavy, fontSize: 18, letterSpacing: 3, color: COLORS.ink, textAlign: 'center',
  },
  joinError: { fontFamily: FONT.bold, fontSize: 13, color: COLORS.red, marginTop: 8, textAlign: 'center' },
  cancelText: { fontFamily: FONT.heavy, fontSize: 14, color: COLORS.label, textAlign: 'center' },
  cmPolaroid: {
    backgroundColor: '#FFFDF7', padding: 6, paddingBottom: 18, transform: [{ rotate: '-3deg' }], marginTop: 4,
    ...Platform.select({ ios: { shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 4 } }, default: { elevation: 4 } }),
  },
  cmName: { fontFamily: FONT.display, fontSize: 20, color: COLORS.ink, textAlign: 'center', marginTop: 12 },
  cmUser: { fontFamily: FONT.body, fontSize: 13, color: COLORS.muted },
  cmPills: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 },
  cmPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.paperInset, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  cmPillText: { fontFamily: FONT.heavy, fontSize: 12, color: COLORS.ink },
});