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
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  UIManager,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Image,
  ImageSourcePropType,
} from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { T, HEADER_BG, HEADER_TEXT, activeTheme } from '../../../src/theme/theme';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { getClassEnrollments, getClassGroups, joinClass } from '../../../src/api/classrooms';
import { getMyProgress, getProgressDetail } from '../../../src/api/assignments';
import { getMyRewardSummary } from '../../../src/api/rewards';
import { ClassEnrollment, Group } from '../../../src/types/classrooms';
import { QuestProgress } from '../../../src/types/assignments';
import { Ionicons } from '@expo/vector-icons';
import KeyboardSafe from '../../../src/components/KeyboardSafe';
import AppHeader from '../../../src/components/AppHeader';
import { useCoachTarget } from '../../../src/components/CoachTour';
import QuestCover from '../../../src/components/QuestCover';
import { Avatar, prefetchAvatars } from '../../../src/components/Avatar';
import { FadeIn, PressableScale, AnimatedBar, CountUp, Pop, motionReduced } from '../../../src/components/Motion';
import { useAuth } from '../../../src/context/AuthContext';
import { refreshClasses, inSelectedClass, useClassScope, selectClass } from '../../../src/utils/selectedClass';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import BlockLoader from '../../../src/components/BlockLoader';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const GOLD = T('#F5B921');
const CREAM = T('#F5EDD8');
const BG_COLOR = '#F3F3EE';
const BROWN = T('#5C2C16');
const GREEN = '#22C55E';
const ORANGE = T('#EA580C');

const AVATAR_COLORS = ['#f87171', '#4ade80', T('#fbbf24'), '#60a5fa', '#f472b6', '#fb923c', '#34d399', '#38bdf8'];

// Retro pop palette: flat bright colors with thick dark outlines
const INK = '#2B1B12';
const BG_GRADIENT: [string, string, string] =
  activeTheme === 'school'
    ? ['#A9D6FF', '#FFF2BE', '#BDEFE8']
    : ['#FFC8DD', '#FFF1B6', '#B8F0E6'];
const STAT_COLORS = ['#FFD23F', activeTheme === 'school' ? '#7FB5FF' : '#FF7AA8', '#34D1BF'];
const QUEST_CARD_COLORS = ['#C2185B', '#0B7F8C', '#500500', '#0F414A', '#000F6E']; // raspberry, teal, rosewood, midnight blue, sapphire

// Cover pictures of the Table Setting Guide and Game tiles (4:3, no text on them, flat colour along the bottom edge)
const COVER_GUIDE = require('../../../assets/images/covers/cover_table_guide_tile.png');
const COVER_GAME = require('../../../assets/images/covers/cover_table_game_tile.png');
const COVER_ASPECT = 4 / 3;

/** Pulsing wrapper for the quest cards: a clear, rhythmic "heartbeat" scale (no glow). Native driver only. */
function PulseCard({ width, children }: { width: number; children: React.ReactNode }) {
  const beat = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (motionReduced()) return; // stays still when the phone asks to reduce motion
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(beat, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(beat, { toValue: 0, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [beat]);

  return (
    <Animated.View style={{ width, transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.015] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** Gold "running light" border that spins around a tile, with a soft pulsing glow behind it.
 *  A big gradient square rotates behind the tile and only shows in the thin ring around it. Native driver only; still when reduced motion is on. */
function GlowBorder({ children, delay = 0, radius = 18, id = 'gb' }: { children: React.ReactNode; delay?: number; radius?: number; id?: string }) {
  const BW = 3;
  const spin = useRef(new Animated.Value(0)).current;
  const beat = useRef(new Animated.Value(0)).current;
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (motionReduced()) {
      beat.setValue(0.6);
      return;
    }
    const rot = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 3400, easing: Easing.linear, useNativeDriver: true }));
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(beat, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(beat, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const t = setTimeout(() => rot.start(), delay); // the two tiles start out of step
    pulse.start();
    return () => {
      clearTimeout(t);
      rot.stop();
      pulse.stop();
    };
  }, [spin, beat, delay]);

  const d = box ? Math.ceil(Math.hypot(box.w, box.h)) + 8 : 0;

  return (
    <View style={[styles.glowTileWrap, { borderRadius: radius }]}>
      {/* soft glow around the tile */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { opacity: beat.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }]}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              top: 2 - i * 3, left: 2 - i * 3, right: 2 - i * 3, bottom: 2 - i * 3,
              borderRadius: radius + i * 3,
              backgroundColor: GOLD,
              opacity: 0.09,
            }}
          />
        ))}
      </Animated.View>

      {/* ring with the spinning light */}
      <View
        onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        style={{ borderRadius: radius, overflow: 'hidden', padding: BW, backgroundColor: 'rgba(245, 185, 33, 0.55)' }}
      >
        {box && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: (box.w - d) / 2,
              top: (box.h - d) / 2,
              width: d,
              height: d,
              transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
            }}
          >
            <Svg width={d} height={d}>
              <Defs>
                <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
                  <Stop offset="0.38" stopColor={GOLD} stopOpacity="0.4" />
                  <Stop offset="0.5" stopColor="#FFF3B0" stopOpacity="1" />
                  <Stop offset="0.62" stopColor={GOLD} stopOpacity="0.4" />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width={d} height={d} fill={`url(#${id})`} />
            </Svg>
          </Animated.View>
        )}
        <View style={{ borderRadius: radius - BW, overflow: 'hidden' }}>{children}</View>
      </View>
    </View>
  );
}

/** A tile with a cover picture on top and the title and description under it, on a panel painted the same
 *  colour as the bottom edge of the cover, so the picture and the panel read as one piece. */
function CoverTile({
  cover,
  title,
  subtitle,
  panelColor,
  subtitleColor,
  onPress,
}: {
  cover: ImageSourcePropType;
  title: string;
  subtitle: string;
  panelColor: string; // the flat colour along the bottom edge of the cover picture
  subtitleColor: string;
  onPress: () => void;
}) {
  return (
    <PressableScale
      style={[styles.coverTile, { backgroundColor: panelColor }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
    >
      {/* a box with the cover's shape; the picture fills it (an Image alone keeps the picture's own pixel height) */}
      <View style={styles.coverBox}>
        <Image source={cover} style={styles.fill} resizeMode="cover" />
      </View>
      <View style={styles.coverPanel}>
        <Text style={styles.coverTitle} numberOfLines={2}>{title}</Text>
        <Text style={[styles.coverSub, { color: subtitleColor }]} numberOfLines={2}>{subtitle}</Text>
      </View>
    </PressableScale>
  );
}

/** Smooth vertical gradient background that follows the active theme. */
function HomeBackdrop() {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
      <Defs>
        <LinearGradient id="hbBg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={BG_GRADIENT[0]} />
          <Stop offset="0.5" stopColor={BG_GRADIENT[1]} />
          <Stop offset="1" stopColor={BG_GRADIENT[2]} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#hbBg)" />
    </Svg>
  );
}

export default function StudentHome() {
  const router = useRouter();
  const target = useCoachTarget();
  const { user } = useAuth();
  const scope = useClassScope();
  const { width: screenWidth } = useWindowDimensions();

  const isCompact = screenWidth < 375;
  const isTablet = screenWidth >= 700;
  const horizontalPad = isTablet ? 28 : isCompact ? 16 : 20;

  const [questIndex, setQuestIndex] = useState(0);
  const [classmates, setClassmates] = useState<ClassEnrollment[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupExpanded, setGroupExpanded] = useState(false);

  // Grand entrance animations when opening / focusing the Home screen
  const headerScroll = useRef(new Animated.Value(0)).current; // collapses the header while scrolling down
  const [headerH, setHeaderH] = useState(150); // full height of the floating header, so the content starts below it
  const stageAnim = useRef(new Animated.Value(0)).current;
  const hudAnim = useRef(new Animated.Value(0)).current;
  const squadAnim = useRef(new Animated.Value(0)).current;
  const sweepAnim = useRef(new Animated.Value(0)).current;

  const playGrandEntrance = useCallback(() => {
    if (motionReduced()) {
      stageAnim.setValue(1);
      hudAnim.setValue(1);
      squadAnim.setValue(1);
      sweepAnim.setValue(0);
      return;
    }

    stageAnim.setValue(0);
    hudAnim.setValue(0);
    squadAnim.setValue(0);
    sweepAnim.setValue(0);

    Animated.stagger(95, [
      Animated.spring(stageAnim, {
        toValue: 1,
        friction: 7.5,
        tension: 62,
        useNativeDriver: true,
      }),
      Animated.spring(hudAnim, {
        toValue: 1,
        friction: 8,
        tension: 68,
        useNativeDriver: true,
      }),
      Animated.spring(squadAnim, {
        toValue: 1,
        friction: 8,
        tension: 72,
        useNativeDriver: true,
      }),
    ]).start();

    Animated.timing(sweepAnim, {
      toValue: 1,
      duration: 950,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [stageAnim, hudAnim, squadAnim, sweepAnim]);

  useEffect(() => {
    prefetchAvatars([
      ...classmates.map((c) => c.student.profile_picture),
      ...groups.flatMap((g) => g.members.map((m) => m.student.profile_picture)),
    ]);
  }, [classmates, groups]);

  const [progress, setProgress] = useState<QuestProgress[]>([]);
  const [totals, setTotals] = useState<{ points: number; badges: number } | null>(null);
  const [selectedClassmate, setSelectedClassmate] = useState<ClassEnrollment | null>(null);
  const [nextSteps, setNextSteps] = useState<
    Record<number, { stepId: number | null; order: number | null; percent: number }>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const lastLoadAt = useRef(0);
  const classDataFor = useRef<number | null>(null);

  // ---- Join class modal ----
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  const loadClassData = useCallback(async (classId: number | null, force = false) => {
    if (classId === null) {
      setClassmates([]);
      setGroups([]);
      setGroupExpanded(false);
      classDataFor.current = null;
      return;
    }
    if (!force && classDataFor.current === classId) return;
    const [enrollments, groupsData] = await Promise.all([
      getClassEnrollments(classId),
      getClassGroups(classId),
    ]);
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

  useEffect(() => {
    if (!isLoading) {
      playGrandEntrance();
    }
  }, [isLoading, playGrandEntrance]);

  useFocusEffect(
    useCallback(() => {
      if (!isLoading) {
        playGrandEntrance();
      }
      if (Date.now() - lastLoadAt.current < 20000) return;
      loadEverything();
    }, [isLoading, playGrandEntrance, loadEverything])
  );

  useEffect(() => {
    if (!isLoading) {
      setGroupExpanded(false);
      setQuestIndex(0);
      loadClassData(scope.selectedId).catch(() => {});
    }
  }, [scope.selectedId]);

  useEffect(() => {
    const todo = progress
      .filter((p) => !p.completed_at && nextSteps[p.id]?.percent !== p.percent_complete)
      .slice(0, 8);
    if (todo.length === 0) return;
    let alive = true;
    Promise.all(
      todo.map(async (p) => {
        try {
          const d = await getProgressDetail(p.id);
          const step = d.steps.find((st) => st.status === 'available');
          return [p.id, { stepId: step ? step.id : null, order: step ? step.step_order : null, percent: p.percent_complete }] as const;
        } catch {
          return null;
        }
      })
    ).then((results) => {
      if (!alive) return;
      setNextSteps((prev) => {
        const next = { ...prev };
        results.forEach((r) => {
          if (r) next[r[0]] = r[1];
        });
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [progress]);

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadEverything(true);
    setIsRefreshing(false);
    playGrandEntrance();
  }

  function openQuest(item: QuestProgress) {
    router.push(`/(student)/quest/${item.id}/overview` as any);
  }

  function continueLabel(item: QuestProgress): string {
    if (item.completed_at) return 'View quest';
    const n = nextSteps[item.id];
    if (!n) return 'Continue';
    if (n.order == null) return 'Open quest';
    return item.percent_complete === 0 && n.order === 1 ? `Start step ${n.order}` : `Continue step ${n.order}`;
  }

  function continueQuest(item: QuestProgress) {
    const n = nextSteps[item.id];
    if (!item.completed_at && n?.stepId) {
      router.push(`/(student)/quest/${item.id}/step/${n.stepId}` as any);
    } else {
      openQuest(item);
    }
  }

  function classmateDisplayName(c: ClassEnrollment): string {
    return c.student.first_name || c.student.username;
  }

  function findGroupNumberFor(studentId: number): number | null {
    const group = groups.find((g) => g.members.some((m) => m.student.id === studentId));
    return group ? group.group_number : null;
  }

  function toggleGroupDrawer() {
    if (!motionReduced()) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setGroupExpanded((prev) => !prev);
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
    return (
      <View style={styles.centered}>
        <BlockLoader />
      </View>
    );
  }

  const classProgress = progress.filter((p) => inSelectedClass(scope, p.group));
  const carouselQuests: QuestProgress[] = classProgress.filter(
    (p) => !p.completed_at || p.review_status === 'none' || p.review_status === 'resubmit'
  );

  const CARD_GAP = 12;
  const peekWidth = carouselQuests.length > 1 ? (isTablet ? 48 : isCompact ? 24 : 32) : 0;
  const cardWidth = Math.max(260, Math.min(screenWidth - horizontalPad * 2 - peekWidth, 540));
  const snapInterval = cardWidth + CARD_GAP;

  function handleQuestScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const idx = Math.round(e.nativeEvent.contentOffset.x / snapInterval);
    setQuestIndex(Math.max(0, Math.min(idx, carouselQuests.length - 1)));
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

  const modalCardWidth = Math.min(screenWidth - horizontalPad * 2, 340);

  const stageEntranceStyle = {
    opacity: stageAnim,
    transform: [
      { translateY: stageAnim.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) },
      { scale: stageAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
    ],
  };

  const hudEntranceStyle = {
    opacity: hudAnim,
    transform: [
      { translateY: hudAnim.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
      { scale: hudAnim.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) },
    ],
  };

  const squadEntranceStyle = {
    opacity: squadAnim,
    transform: [
      { translateY: squadAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
    ],
  };

  const sweepStyle = {
    opacity: sweepAnim.interpolate({
      inputRange: [0, 0.2, 0.85, 1],
      outputRange: [0, 0.55, 0.35, 0],
    }),
    transform: [
      {
        translateX: sweepAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-screenWidth * 0.9, screenWidth * 1.1],
        }),
      },
      { rotate: '-14deg' },
    ],
  };

  return (
    <View style={styles.screen}>
      <HomeBackdrop />

      {/* Golden stage light sweep on screen open */}
      <Animated.View pointerEvents="none" style={[styles.lightSweep, sweepStyle]} />

      <AppHeader role="student" scrollY={headerScroll} onExpandedHeight={setHeaderH}>
        {scope.classes.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.headerChipsScroll}
            contentContainerStyle={[styles.headerChips, { paddingHorizontal: horizontalPad }]}
          >
            {scope.classes.map((c) => {
              const active = c.id === scope.selectedId;
              return (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => selectClass(c.id)}
                  style={[styles.hChip, active && styles.hChipActive]}
                  accessibilityRole="button"
                  accessibilityLabel={`Class ${c.class_name}`}
                >
                  <Text style={[styles.hChipText, active && styles.hChipTextActive]} numberOfLines={1}>
                    {c.class_name}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity style={[styles.hChip, styles.hChipJoin]} onPress={() => setShowJoinModal(true)}>
              <Ionicons name="add" size={14} color={HEADER_TEXT} />
              <Text style={styles.hChipText} numberOfLines={1}>Join another class</Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </AppHeader>

      <ScrollView
        style={[styles.container, { paddingHorizontal: horizontalPad }]}
        contentContainerStyle={{ paddingTop: headerH, paddingBottom: NAV_CLEARANCE }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: headerScroll } } }], { useNativeDriver: false })}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={BROWN} progressViewOffset={headerH} />}
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {scope.classes.length === 0 && (
          <Animated.View style={stageEntranceStyle}>
            <PressableScale style={styles.joinClassCard} onPress={() => setShowJoinModal(true)}>
              <View style={styles.emptyBadgeIcon}>
                <Ionicons name="sparkles" size={22} color={ORANGE} />
              </View>
              <Text style={styles.joinClassCardTitle}>No class joined yet</Text>
              <Text style={styles.joinClassCardSubtitle}>Enter your teacher's invite code to unlock quests and your squad</Text>
              <View style={styles.joinClassCardButton}>
                <Text style={styles.joinClassCardButtonText}>Join a Class</Text>
              </View>
            </PressableScale>
          </Animated.View>
        )}

        {/* HUD Stats Strip */}
        <Animated.View style={[styles.statsRow, hudEntranceStyle]} {...target('home-stats')}>
          <FadeIn delay={140} style={[styles.statCard, { backgroundColor: STAT_COLORS[0] }]}>
            <View style={[styles.statIconBadge, { backgroundColor: '#fff' }]}>
              <Ionicons name="star" size={16} color={GOLD} />
            </View>
            <CountUp value={totalPoints} style={styles.statValue} delay={240} />
            <Text style={styles.statLabel} numberOfLines={1}>POINTS</Text>
          </FadeIn>
          <FadeIn delay={200} style={[styles.statCard, { backgroundColor: STAT_COLORS[1] }]}>
            <View style={[styles.statIconBadge, { backgroundColor: '#fff' }]}>
              <Ionicons name="ribbon" size={16} color={ORANGE} />
            </View>
            <CountUp value={totalBadges} style={styles.statValue} delay={320} />
            <Text style={styles.statLabel} numberOfLines={1}>BADGES</Text>
          </FadeIn>
          <FadeIn delay={260} style={[styles.statCard, { backgroundColor: STAT_COLORS[2] }]}>
            <View style={[styles.statIconBadge, { backgroundColor: '#fff' }]}>
              <Ionicons name="checkmark-circle" size={16} color={GREEN} />
            </View>
            <CountUp value={doneCount} style={styles.statValue} delay={400} />
            <Text style={styles.statLabel} numberOfLines={1}>DONE</Text>
          </FadeIn>
        </Animated.View>

        {/* Hero Quest Stage */}
        <Animated.View style={[stageEntranceStyle, { marginBottom: 14 }]}>
          {carouselQuests.length > 0 ? (
            <View>
              <View style={styles.stageTopBar}>
                <View style={styles.stageTitleWrap}>
                  <Ionicons name="flame" size={15} color={ORANGE} />
                  <Text style={styles.stageHeading} numberOfLines={1}>Quest Deck</Text>
                </View>
                <View style={styles.stageCounterPill}>
                  <Text style={styles.stageCounterText} numberOfLines={1}>
                    {carouselQuests.length} active
                  </Text>
                </View>
              </View>

              <View style={[styles.questCarouselWrap, { marginHorizontal: -horizontalPad }]} {...target('home-quest')}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={snapInterval}
                  snapToAlignment="start"
                  decelerationRate="fast"
                  onMomentumScrollEnd={handleQuestScrollEnd}
                  contentContainerStyle={[styles.questCarouselRow, { paddingHorizontal: horizontalPad }]}
                >
                  {carouselQuests.map((quest, index) => {
                    const isPrimary = index === 0;
                    const isResubmit = quest.review_status === 'resubmit';
                    const modeLabel = quest.quest_mode === 'group' ? 'Group Quest' : 'Solo Quest';
                    const earnedPts = quest.points_earned || 0;

                    return (
                      <PulseCard key={quest.id} width={cardWidth}>
                      <PressableScale
                        style={[styles.currentQuestCard, { width: cardWidth, backgroundColor: QUEST_CARD_COLORS[index % QUEST_CARD_COLORS.length] }]}
                        onPress={() => openQuest(quest)}
                        scaleTo={0.98}
                      >
                        <View style={styles.cardTopAccent} />

                        {/* Row 1: Quest status on left, mode pill on right */}
                        <View style={styles.questMetaRow}>
                          <View style={[styles.questBadge, isPrimary ? styles.questBadgePrimary : styles.questBadgeSecondary]}>
                            <Text
                              style={[styles.questBadgeText, isPrimary ? styles.questBadgeTextPrimary : styles.questBadgeTextSecondary]}
                              numberOfLines={1}
                            >
                              {isPrimary ? 'CURRENT QUEST' : 'IN PROGRESS'}
                            </Text>
                          </View>

                          <View style={styles.modePill}>
                            <Ionicons
                              name={quest.quest_mode === 'group' ? 'people' : 'person'}
                              size={12}
                              color={GOLD}
                            />
                            <Text style={styles.modePillText} numberOfLines={1}>{modeLabel}</Text>
                          </View>
                        </View>

                        {/* Row 2: Cover artwork + title + reward/XP tag */}
                        <View style={styles.currentQuestTop}>
                          <View style={styles.questIconFrame}>
                            <QuestCover url={quest.quest_cover_image_url} style={styles.questIcon} iconSize={24} />
                          </View>
                          <View style={styles.questTitleCol}>
                            <Text style={styles.currentQuestTitle} numberOfLines={2}>
                              {quest.quest_title}
                            </Text>
                            <View style={styles.questSubRow}>
                              <View style={styles.xpChip}>
                                <Ionicons name="sparkles" size={11} color={GOLD} />
                                <Text style={styles.xpChipText} numberOfLines={1}>
                                  {earnedPts > 0 ? `${earnedPts} pts earned` : 'Earn XP & badges'}
                                </Text>
                              </View>
                            </View>
                          </View>
                          <View style={styles.chevronCircle}>
                            <Ionicons name="chevron-forward" size={18} color={GOLD} />
                          </View>
                        </View>

                        {/* Dedicated resubmit banner separated from top status badges */}
                        {isResubmit && (
                          <View style={styles.resubmitBanner}>
                            <Ionicons name="refresh-circle" size={16} color="#FDBA74" />
                            <Text style={styles.resubmitBannerText} numberOfLines={2}>
                              Resubmission requested — check feedback and try again
                            </Text>
                          </View>
                        )}

                        {/* Progress meter */}
                        <View style={styles.progressSection}>
                          <View style={styles.progressHeaderRow}>
                            <Text style={styles.progressLabel}>Completion</Text>
                            <Text style={styles.percentText}>{quest.percent_complete}%</Text>
                          </View>
                          <AnimatedBar
                            percent={quest.percent_complete}
                            trackStyle={styles.progressBarTrack}
                            fillStyle={styles.progressBarFill}
                            delay={280}
                          />
                        </View>

                        {/* Primary action CTA */}
                        <TouchableOpacity
                          style={styles.continueButton}
                          onPress={() => continueQuest(quest)}
                          activeOpacity={0.86}
                          accessibilityRole="button"
                        >
                          <Text style={styles.continueButtonText} numberOfLines={1}>{continueLabel(quest)}</Text>
                          <Ionicons name="play" size={14} color="#3A2B1A" />
                        </TouchableOpacity>
                      </PressableScale>
                      </PulseCard>
                    );
                  })}
                </ScrollView>

                {carouselQuests.length > 1 && (
                  <View style={styles.dotsRow}>
                    {carouselQuests.map((q, i) => (
                      <View key={q.id} style={[styles.dot, i === questIndex && styles.dotActive]} />
                    ))}
                  </View>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.caughtUpCard}>
              <Ionicons name="trophy" size={24} color={GOLD} />
              <Text style={styles.caughtUpTitle}>
                {classProgress.length > 0 ? 'All caught up!' : 'No quests assigned yet'}
              </Text>
              <Text style={styles.caughtUpSub}>
                {classProgress.length > 0
                  ? 'You have completed every active quest in this class.'
                  : 'Check back soon or pull down to refresh your quest board.'}
              </Text>
            </View>
          )}
        </Animated.View>

        {/* Squad & Classmates Entrance Zone */}
        <Animated.View style={squadEntranceStyle}>
          {/* Learn + play: table setting guide and game */}
          <View style={styles.learnRow}>
            <GlowBorder id="gbGuide">
              <CoverTile
                cover={COVER_GUIDE}
                panelColor="#FCEFCB"
                subtitleColor="#7A5418"
                title="Table Setting Guide"
                subtitle="Learn the names of wares and utensils"
                onPress={() => router.push('/(student)/table-guide' as any)}
              />
            </GlowBorder>
            <GlowBorder id="gbGame" delay={900}>
              <CoverTile
                cover={COVER_GAME}
                panelColor="#F1B827"
                subtitleColor="#4A2A10"
                title="Table Setting Game"
                subtitle="Drag items into the right place"
                onPress={() => router.push('/(student)/table-game' as any)}
              />
            </GlowBorder>
          </View>

          {scope.classes.length > 0 && (
            myGroup ? (
              <View style={styles.groupAccordionCard}>
                <TouchableOpacity
                  style={styles.groupAccordionHeader}
                  onPress={toggleGroupDrawer}
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: groupExpanded }}
                >
                  <View style={styles.groupRowIcon}>
                    <Ionicons name="people" size={20} color="#1F4D7A" />
                  </View>
                  <View style={styles.groupTextCol}>
                    <View style={styles.groupTitleLine}>
                      <Text style={styles.groupRowTitle} numberOfLines={1}>{myGroupLabel}</Text>
                      {iAmLeader && (
                        <View style={styles.leaderTag}>
                          <Text style={styles.leaderTagText} numberOfLines={1}>LEADER</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.groupRowSub} numberOfLines={1}>
                      {myGroup.members.length} {myGroup.members.length === 1 ? 'teammate' : 'teammates'} · {groupExpanded ? 'Tap to hide members' : 'Tap to view members'}
                    </Text>
                  </View>
                  <View style={[styles.rowArrowPill, groupExpanded && styles.rowArrowPillActive]}>
                    <Ionicons
                      name={groupExpanded ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={BROWN}
                    />
                  </View>
                </TouchableOpacity>

                {groupExpanded && (
                  <View style={styles.groupDrawerBody}>
                    <View style={styles.groupDrawerDivider} />
                    <ScrollView
                      style={styles.groupMembersScroll}
                      contentContainerStyle={styles.groupMembersList}
                      nestedScrollEnabled
                      showsVerticalScrollIndicator={myGroup.members.length > 4}
                    >
                      {myGroup.members.map((m, idx) => {
                        const fullName = [m.student.first_name, m.student.last_name].filter(Boolean).join(' ') || m.student.username;
                        const isMemberLeader = myGroup.leader?.id === m.student.id;
                        const isCurrentUser = user?.id === m.student.id;
                        const accent = AVATAR_COLORS[idx % AVATAR_COLORS.length];

                        return (
                          <View
                            key={m.id ?? m.student.id}
                            style={[styles.groupMemberRow, isCurrentUser && styles.groupMemberRowMe]}
                          >
                            <Avatar
                              picture={m.student.profile_picture}
                              name={fullName}
                              size={38}
                              color={accent}
                            />
                            <View style={styles.groupMemberInfo}>
                              <View style={styles.groupMemberNameRow}>
                                <Text style={styles.groupMemberName} numberOfLines={1}>
                                  {fullName}
                                </Text>
                                {isCurrentUser && (
                                  <Text style={styles.youBadge} numberOfLines={1}>YOU</Text>
                                )}
                              </View>
                              <Text style={styles.groupMemberHandle} numberOfLines={1}>
                                @{m.student.username}
                              </Text>
                            </View>
                            {isMemberLeader && (
                              <View style={styles.memberLeaderPill}>
                                <Ionicons name="shield-checkmark" size={11} color="#3A2B1A" />
                                <Text style={styles.memberLeaderText} numberOfLines={1}>LEADER</Text>
                              </View>
                            )}
                          </View>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.groupAccordionCard}>
                <View style={styles.groupAccordionHeader}>
                  <View style={styles.groupRowIcon}>
                    <Ionicons name="people-outline" size={20} color="#1F4D7A" />
                  </View>
                  <View style={styles.groupTextCol}>
                    <Text style={styles.groupRowTitle} numberOfLines={1}>No group yet</Text>
                    <Text style={styles.groupRowSub} numberOfLines={1}>Your teacher will assign your group soon.</Text>
                  </View>
                </View>
              </View>
            )
          )}

          {/* Classmates Strip */}
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeader}>Classmates</Text>
            {classmates.length > 0 && (
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{classmates.length}</Text>
              </View>
            )}
          </View>
          {classmates.length === 0 ? (
            <Text style={styles.emptyText}>No classmates yet.</Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.classmateCard}
              contentContainerStyle={styles.classmateStrip}
            >
              {classmates.map((c, index) => {
                const accent = AVATAR_COLORS[index % AVATAR_COLORS.length];
                return (
                  <TouchableOpacity
                    key={c.id}
                    style={styles.classmateItem}
                    onPress={() => setSelectedClassmate(c)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.avatarRing, { borderColor: accent }]}>
                      <Avatar
                        picture={c.student.profile_picture}
                        name={classmateDisplayName(c)}
                        size={46}
                        color={accent}
                      />
                    </View>
                    <Text style={styles.classmateName} numberOfLines={1}>
                      {classmateDisplayName(c)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </Animated.View>

        {/* Classmate Detail Modal */}
        <Modal
          visible={selectedClassmate !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setSelectedClassmate(null)}
        >
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={() => setSelectedClassmate(null)}
          >
            <TouchableOpacity activeOpacity={1} style={[styles.cmCard, { width: Math.min(modalCardWidth, 310) }]}>
              {selectedClassmate && (() => {
                const st = selectedClassmate.student;
                const groupNumber = findGroupNumberFor(st.id);
                const sectionText = st.section && st.section.trim() ? st.section : null;
                return (
                  <>
                    <View style={styles.cmBanner} />
                    <Pop style={styles.cmAvatarRing}>
                      <Avatar
                        picture={st.profile_picture}
                        name={st.first_name || st.username}
                        size={84}
                        color={T('#ea580c')}
                      />
                    </Pop>
                    <Text style={styles.cmName} numberOfLines={2}>
                      {[st.first_name, st.last_name].filter(Boolean).join(' ') || st.username}
                    </Text>
                    <Text style={styles.cmUser} numberOfLines={1}>@{st.username}</Text>
                    <View style={styles.cmPills}>
                      <View style={[styles.cmPill, groupNumber !== null ? styles.cmPillGold : styles.cmPillSoft]}>
                        <Ionicons name="people" size={13} color={BROWN} />
                        <Text style={styles.cmPillText}>{groupNumber !== null ? `Group ${groupNumber}` : 'No group yet'}</Text>
                      </View>
                      {sectionText ? (
                        <View style={[styles.cmPill, styles.cmPillSoft]}>
                          <Ionicons name="school" size={13} color={BROWN} />
                          <Text style={styles.cmPillText}>{sectionText}</Text>
                        </View>
                      ) : null}
                    </View>
                    <TouchableOpacity style={styles.cmClose} onPress={() => setSelectedClassmate(null)}>
                      <Text style={styles.cmCloseText}>Close</Text>
                    </TouchableOpacity>
                  </>
                );
              })()}
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Join Class Modal */}
        <Modal
          visible={showJoinModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowJoinModal(false)}
        >
          <KeyboardSafe style={styles.modalOverlay}>
            <View style={[styles.modalCard, { width: modalCardWidth }]}>
              <Text style={styles.modalName}>Join a Class</Text>
              <Text style={styles.modalSection}>Enter the invite code your teacher shared</Text>

              <TextInput
                style={styles.joinInput}
                placeholder="e.g. K7XQPM"
                autoCapitalize="characters"
                value={inviteCodeInput}
                onChangeText={setInviteCodeInput}
              />

              {joinError ? <Text style={styles.joinErrorText}>{joinError}</Text> : null}

              <TouchableOpacity style={styles.joinSubmitButton} onPress={handleJoinClass} disabled={isJoining}>
                {isJoining ? <ActivityIndicator color="#fff" /> : <Text style={styles.joinSubmitButtonText}>Join</Text>}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => { setShowJoinModal(false); setJoinError(''); setInviteCodeInput(''); }}
                style={{ marginTop: 10 }}
              >
                <Text style={styles.joinCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </KeyboardSafe>
        </Modal>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG_COLOR },
  lightSweep: {
    position: 'absolute',
    top: -120,
    width: 140,
    height: '140%',
    backgroundColor: 'rgba(255, 226, 122, 0.35)',
    zIndex: 2,
  },
  container: { flex: 1, paddingTop: 14 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: BG_COLOR },
  error: { color: '#B3261E', marginBottom: 12, fontSize: 13 },
  emptyText: { color: T('#8A6A2A'), fontStyle: 'italic', marginBottom: 12 },

  // Header class switcher chips
  headerChipsScroll: { flexGrow: 0 },
  headerChips: { gap: 8, alignItems: 'center' },
  hChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 200,
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)',
  },
  hChipActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  hChipJoin: { borderStyle: 'dashed', backgroundColor: 'transparent' },
  hChipText: { fontSize: 13, fontWeight: '700', color: HEADER_TEXT, flexShrink: 1 },
  hChipTextActive: { color: '#3A2B1A', fontWeight: '800' },

  // Empty & caught-up states
  joinClassCard: {
    backgroundColor: '#fff', borderRadius: 20, borderWidth: 1.5, borderColor: '#F3D98B',
    borderStyle: 'dashed', padding: 22, alignItems: 'center', marginTop: 8, marginBottom: 14,
  },
  emptyBadgeIcon: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFEDD5',
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  joinClassCardTitle: { fontSize: 16, fontWeight: '900', color: BROWN },
  joinClassCardSubtitle: { fontSize: 12, color: T('#8A6A2A'), textAlign: 'center', marginTop: 4, marginBottom: 14 },
  joinClassCardButton: { backgroundColor: ORANGE, borderRadius: 20, paddingHorizontal: 22, paddingVertical: 10 },
  joinClassCardButtonText: { color: '#fff', fontWeight: '800', fontSize: 13 },

  caughtUpCard: {
    backgroundColor: '#fff', borderRadius: 20, padding: 20, alignItems: 'center',
    marginTop: 4, marginBottom: 16, borderWidth: 1, borderColor: 'rgba(92, 44, 22, 0.08)',
    borderBottomWidth: 3, borderBottomColor: 'rgba(92, 44, 22, 0.14)',
  },
  caughtUpTitle: { fontSize: 16, fontWeight: '900', color: BROWN, marginTop: 8 },
  caughtUpSub: { fontSize: 12, color: T('#8A6A2A'), textAlign: 'center', marginTop: 4 },

  // Quest stage header
  stageTopBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, marginBottom: 8,
  },
  stageTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  stageHeading: { fontSize: 13, fontWeight: '900', color: INK, letterSpacing: 0.7, textTransform: 'uppercase' },
  stageCounterPill: {
    backgroundColor: '#FFD23F', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3,
    borderWidth: 2, borderColor: INK, flexShrink: 0,
  },
  stageCounterText: { fontSize: 11, fontWeight: '900', color: INK },

  // Quest carousel
  // vertical padding (cancelled by the negative margin) leaves room for the pulse so it is never clipped
  questCarouselWrap: { marginVertical: -4, marginBottom: 6 },
  questCarouselRow: { gap: 12, paddingVertical: 14 },

  currentQuestCard: {
    backgroundColor: BROWN,
    borderRadius: 24,
    padding: 16,
    borderWidth: 3,
    borderColor: INK,
  },
  cardTopAccent: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 2,
    backgroundColor: 'rgba(255, 248, 214, 0.35)',
    borderRadius: 999,
  },
  questMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  questBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    flexShrink: 1,
  },
  questBadgePrimary: {
    backgroundColor: GOLD,
  },
  questBadgeSecondary: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  questBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  questBadgeTextPrimary: {
    color: '#3A2B1A',
  },
  questBadgeTextSecondary: {
    color: CREAM,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.26)',
    borderWidth: 1,
    borderColor: 'rgba(255, 216, 77, 0.22)',
    flexShrink: 0,
  },
  modePillText: {
    color: CREAM,
    fontSize: 11,
    fontWeight: '700',
  },

  currentQuestTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  questIconFrame: {
    padding: 2,
    borderRadius: 17,
    backgroundColor: 'rgba(245, 185, 33, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(245, 185, 33, 0.45)',
  },
  questTitleCol: { flex: 1, minWidth: 0 },
  questIcon: {
    width: 56,
    height: 56,
    borderRadius: 15,
  },
  currentQuestTitle: { color: '#fff', fontSize: 18, fontWeight: '900', lineHeight: 23 },
  questSubRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  xpChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 185, 33, 0.16)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: '100%',
  },
  xpChipText: { color: GOLD, fontSize: 11, fontWeight: '700', flexShrink: 1 },
  chevronCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(245, 185, 33, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  // Dedicated resubmit banner below the title row
  resubmitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(234, 88, 12, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(253, 186, 116, 0.5)',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 12,
  },
  resubmitBannerText: {
    color: '#FFEDD5',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 15,
    flex: 1,
  },

  progressSection: {
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  progressHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabel: { color: CREAM, fontSize: 11, fontWeight: '700', opacity: 0.9 },
  percentText: { color: GOLD, fontSize: 12, fontWeight: '900' },
  progressBarTrack: { height: 9, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 5, overflow: 'hidden' },
  progressBarFill: { height: 9, backgroundColor: GREEN, borderRadius: 5 },

  continueButton: {
    marginTop: 14,
    height: 48,
    borderRadius: 15,
    backgroundColor: GOLD,
    borderWidth: 2.5,
    borderColor: INK,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  continueButtonText: { color: '#3A2B1A', fontSize: 15, fontWeight: '900', letterSpacing: 0.2, flexShrink: 1 },

  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(43,27,18,0.25)' },
  dotActive: { width: 22, backgroundColor: INK },

  // HUD stats strip
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 4, marginBottom: 14, paddingBottom: 2 },
  statCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: INK,
  },
  statIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: INK,
  },
  statValue: { fontSize: 22, fontWeight: '900', color: INK, marginTop: 5 },
  statLabel: { fontSize: 10, color: INK, fontWeight: '900', letterSpacing: 0.8, marginTop: 1, opacity: 0.8 },

  // Table setting guide + game tiles
  learnRow: { flexDirection: 'row', gap: 14, marginBottom: 18, paddingHorizontal: 2 },
  glowTileWrap: {
    flex: 1,
    minWidth: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 7,
    elevation: 4,
  },
  coverTile: { width: '100%', overflow: 'hidden' },
  coverBox: { width: '100%', aspectRatio: COVER_ASPECT },
  fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  coverPanel: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 12, minHeight: 70 },
  coverTitle: { fontSize: 14, fontWeight: '900', color: BROWN, lineHeight: 18 },
  coverSub: { fontSize: 11, fontWeight: '700', marginTop: 2, lineHeight: 15 },

  // Expandable group dropdown card
  groupAccordionCard: {
    backgroundColor: '#fff',
    borderRadius: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(92, 44, 22, 0.08)',
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(92, 44, 22, 0.14)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 7,
    elevation: 4,
    overflow: 'hidden',
  },
  groupAccordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  groupTextCol: { flex: 1, minWidth: 0 },
  groupRowIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#CFE0F5',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  groupTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  groupRowTitle: { fontSize: 14, fontWeight: '800', color: BROWN, flexShrink: 1 },
  leaderTag: {
    backgroundColor: GOLD,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 0,
  },
  leaderTagText: { fontSize: 9, fontWeight: '900', color: '#3A2B1A', letterSpacing: 0.5 },
  groupRowSub: { fontSize: 12, color: T('#8A6A2A'), marginTop: 2 },
  rowArrowPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F6EFE0',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowArrowPillActive: {
    backgroundColor: '#FDE68A',
  },
  groupDrawerBody: {
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  groupDrawerDivider: {
    height: 1,
    backgroundColor: 'rgba(92, 44, 22, 0.08)',
    marginBottom: 10,
  },
  groupMembersScroll: {
    maxHeight: 224,
  },
  groupMembersList: {
    gap: 8,
  },
  groupMemberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: '#FAF6EE',
  },
  groupMemberRowMe: {
    backgroundColor: '#FEF6DF',
    borderWidth: 1,
    borderColor: 'rgba(245, 185, 33, 0.45)',
  },
  groupMemberInfo: { flex: 1, minWidth: 0 },
  groupMemberNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  groupMemberName: { fontSize: 13, fontWeight: '800', color: BROWN, flexShrink: 1 },
  youBadge: {
    fontSize: 9,
    fontWeight: '900',
    color: ORANGE,
    backgroundColor: '#FFEDD5',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    flexShrink: 0,
  },
  groupMemberHandle: { fontSize: 11, color: T('#8A6A2A'), marginTop: 1 },
  memberLeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: GOLD,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    flexShrink: 0,
  },
  memberLeaderText: { fontSize: 9, fontWeight: '900', color: '#3A2B1A', letterSpacing: 0.4 },

  // Classmates strip
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, marginBottom: 10 },
  sectionHeader: { fontSize: 13, fontWeight: '900', color: BROWN, letterSpacing: 0.8, textTransform: 'uppercase' },
  countPill: {
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(92, 44, 22, 0.12)',
  },
  countPillText: { fontSize: 11, fontWeight: '800', color: BROWN },

  classmateCard: {
    backgroundColor: '#fff',
    borderRadius: 18,
    marginBottom: 12,
    flexGrow: 0,
    borderWidth: 1,
    borderColor: 'rgba(92, 44, 22, 0.08)',
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(92, 44, 22, 0.14)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.09,
    shadowRadius: 6,
    elevation: 3,
  },
  classmateStrip: { paddingVertical: 14, paddingHorizontal: 14 },
  classmateItem: { alignItems: 'center', marginRight: 16, width: 62 },
  avatarRing: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
    backgroundColor: '#fff',
  },
  classmateName: { fontSize: 11, color: BROWN, textAlign: 'center', fontWeight: '700' },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  cmCard: { backgroundColor: '#fff', borderRadius: 26, maxWidth: 340, overflow: 'hidden', alignItems: 'center', paddingBottom: 20 },
  cmBanner: { height: 84, width: '100%', backgroundColor: GOLD },
  cmAvatarRing: {
    marginTop: -46, width: 96, height: 96, borderRadius: 48, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', elevation: 4,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
  },
  cmName: { fontSize: 20, fontWeight: '900', color: BROWN, marginTop: 12, textAlign: 'center', paddingHorizontal: 16 },
  cmUser: { fontSize: 13, color: T('#8A6A2A'), marginTop: 2, paddingHorizontal: 16 },
  cmPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 14, paddingHorizontal: 16 },
  cmPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  cmPillGold: { backgroundColor: GOLD },
  cmPillSoft: { backgroundColor: '#F3EBDA' },
  cmPillText: { fontSize: 12, fontWeight: '800', color: BROWN },
  cmClose: { marginTop: 18, backgroundColor: BROWN, borderRadius: 999, paddingHorizontal: 28, paddingVertical: 10 },
  cmCloseText: { color: '#fff', fontSize: 13, fontWeight: '800' },

  modalCard: { backgroundColor: '#fff', borderRadius: 18, padding: 24, alignItems: 'center', maxWidth: 360 },
  modalName: { fontSize: 18, fontWeight: 'bold', textAlign: 'center', color: BROWN },
  modalSection: { fontSize: 14, color: '#666', marginTop: 4, textAlign: 'center' },

  joinInput: {
    width: '100%', borderWidth: 1, borderColor: '#ddd', borderRadius: 10,
    padding: 12, fontSize: 16, textAlign: 'center', letterSpacing: 2,
    marginTop: 16, fontWeight: '700', color: T('#7c2d12'),
  },
  joinErrorText: { color: '#dc2626', fontSize: 12, marginTop: 10, textAlign: 'center' },
  joinSubmitButton: {
    width: '100%', backgroundColor: ORANGE, borderRadius: 12,
    paddingVertical: 12, alignItems: 'center', marginTop: 16,
  },
  joinSubmitButtonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  joinCancelText: { color: T('#8A6A2A'), fontSize: 13 },
}); 