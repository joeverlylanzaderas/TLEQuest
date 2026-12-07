// mobile/app/(teacher)/(tabs)/dashboard.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  InteractionManager,
  Platform,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { T, activeTheme } from '../../../src/theme/theme';
import { useRouter } from 'expo-router';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTeacherDashboardSummary } from '../../../src/api/dashboard';
import { getSubmissions } from '../../../src/api/submissions';
import { getClassEnrollments, getClassGroups } from '../../../src/api/classrooms';
import { TeacherDashboardSummary, RecentActivityEvent } from '../../../src/types/dashboard';
import { Submission } from '../../../src/types/submissions';
import { getSwr, setSwr, isSwrFresh } from '../../../src/utils/swrCache';
import TeacherHeader from '../../../src/components/TeacherHeader';
import { TeacherBackground } from '../../../src/components/TeacherBackground';
import { useCoachTarget } from '../../../src/components/CoachTour';
import { FadeIn, PressableScale, CountUp, Pop } from '../../../src/components/Motion';
import BlockLoader from '../../../src/components/BlockLoader';

const GOLD = T('#EBB852');
const BROWN = T('#5C2C16');
const DARK = T('#3A2B1A');
const TERRACOTTA = '#9E3B33';
const ORANGE = '#EA580C';
const GREEN = '#22A455';

const IS_SCHOOL = activeTheme === 'school';
const HERO_BG = IS_SCHOOL ? '#D9E6F7' : GOLD;
const HERO_GLOW = IS_SCHOOL ? '#5B8FD9' : '#EBB852';
const HERO_BTN_BG = IS_SCHOOL ? '#15366B' : '#43301E';
const TAG_GLOW = IS_SCHOOL ? '#3B82F6' : '#FF9F1C';
const TAG_DOT = IS_SCHOOL ? '#2563EB' : '#D9480F';
const STAT_TILE_BG = IS_SCHOOL ? '#15366B' : '#152524';
const STAT_TILE_GLOW = IS_SCHOOL ? '#15366B' : '#1D3836';
const CREATE_FROST_TINT = IS_SCHOOL
  ? 'rgba(0, 255, 191, 0.85)'
  : 'rgb(63, 201, 118)';
const CREATE_BTN_GLOW = IS_SCHOOL ? '#8BB4E8' : '#7BC47F';
const CREATE_BTN_FG = IS_SCHOOL ? '#15366B' : '#123F22';

const TINT_BLUE = { bg: '#D6E6F8', fg: '#1F4D7A' };
const TINT_GOLD = { bg: '#FFF1C7', fg: '#6B4A00' };
const TINT_ROSE = { bg: '#FBD9DF', fg: '#9F1239' };
const AVATAR_TINTS = [
  { bg: '#F7C9C0', fg: '#7A2E1F' },
  { bg: '#CFE0F5', fg: '#1F4D7A' },
  { bg: '#FBE3A6', fg: '#6B4A00' },
];

interface ClassFilterScope {
  groupIds: Set<number>;
  studentIds: Set<number>;
  studentNames: Set<string>;
}

interface DashboardCache {
  summary: TeacherDashboardSummary;
  pending: Submission[];
  classScopes: Record<string, ClassFilterScope>;
}

const CACHE_KEY = 'teacher:dashboard';

function timeAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function activityIcon(type: RecentActivityEvent['type']): { name: any; color: string } {
  if (type === 'quest_started') return { name: 'play', color: GOLD };
  if (type === 'submission_made') return { name: 'camera', color: ORANGE };
  return { name: 'checkmark', color: GREEN };
}

export default function TeacherDashboard() {
  const target = useCoachTarget();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();

  const initialCache = getSwr<DashboardCache>(CACHE_KEY);
  const [summary, setSummary] = useState<TeacherDashboardSummary | null>(initialCache?.summary ?? null);
  const [pending, setPending] = useState<Submission[]>(initialCache?.pending ?? []);
  const [selectedClassId, setSelectedClassId] = useState<number | string | 'all'>('all');
  const [classScopes, setClassScopes] = useState<Record<string, ClassFilterScope>>(
    initialCache?.classScopes ?? {}
  );
  const [isLoading, setIsLoading] = useState(!initialCache);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Animations: Hero pulse + Frosted Create button shimmer (gated by isFocused)
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const shimmerAnim = useRef(new Animated.Value(-1)).current;

  const fetchClassScope = useCallback(async (classId: number | string) => {
    const key = String(classId);
    try {
      const [enrollments, groups] = await Promise.all([
        getClassEnrollments(Number(classId)).catch(() => []),
        getClassGroups(Number(classId)).catch(() => []),
      ]);

      const groupIds = new Set<number>(groups.map((g) => g.id));
      const studentIds = new Set<number>();
      const studentNames = new Set<string>();

      for (const en of enrollments) {
        if (!en?.student) continue;
        studentIds.add(en.student.id);
        const fullName = `${en.student.first_name ?? ''} ${en.student.last_name ?? ''}`
          .trim()
          .toLowerCase();
        if (fullName) studentNames.add(fullName);
        if (en.student.username) studentNames.add(en.student.username.trim().toLowerCase());
      }

      for (const g of groups) {
        for (const m of g.members ?? []) {
          if (!m?.student) continue;
          studentIds.add(m.student.id);
          const fullName = `${m.student.first_name ?? ''} ${m.student.last_name ?? ''}`
            .trim()
            .toLowerCase();
          if (fullName) studentNames.add(fullName);
          if (m.student.username) studentNames.add(m.student.username.trim().toLowerCase());
        }
      }

      setClassScopes((prev) => {
        const nextScopes = {
          ...prev,
          [key]: { groupIds, studentIds, studentNames },
        };
        const curCache = getSwr<DashboardCache>(CACHE_KEY);
        if (curCache) {
          setSwr<DashboardCache>(CACHE_KEY, { ...curCache, classScopes: nextScopes });
        }
        return nextScopes;
      });
    } catch {
      // Keep fallback if class scope fails
    }
  }, []);

  const loadEverything = useCallback(async (force = false) => {
    if (!force && isSwrFresh(CACHE_KEY)) return;
    setError('');
    try {
      const [sum, subs] = await Promise.all([
        getTeacherDashboardSummary(),
        getSubmissions().catch(() => [] as Submission[]),
      ]);
      const sortedPending = subs
        .filter((s) => !s.is_reviewed)
        .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));

      setSummary(sum);
      setPending(sortedPending);
      setSwr<DashboardCache>(CACHE_KEY, {
        summary: sum,
        pending: sortedPending,
        classScopes: getSwr<DashboardCache>(CACHE_KEY)?.classScopes ?? {},
      });
    } catch (e: any) {
      if (!getSwr<DashboardCache>(CACHE_KEY)) {
        setError(e?.response?.data?.detail || 'Failed to load dashboard.');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const task = InteractionManager.runAfterInteractions(() => {
        loadEverything(false);
      });
      return () => task.cancel();
    }, [loadEverything])
  );

  useEffect(() => {
    if (selectedClassId !== 'all' && !classScopes[String(selectedClassId)]) {
      fetchClassScope(selectedClassId);
    }
  }, [selectedClassId, classScopes, fetchClassScope]);

  // Continuous shimmer loop only while screen is focused
  useEffect(() => {
    if (!isFocused) {
      shimmerAnim.stopAnimation();
      shimmerAnim.setValue(-1);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(1400),
        Animated.timing(shimmerAnim, {
          toValue: -1,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isFocused, shimmerAnim]);

  const classes = useMemo(() => summary?.classes ?? [], [summary?.classes]);

  const selectedClass = useMemo(
    () =>
      selectedClassId === 'all'
        ? null
        : classes.find((c) => String(c.id) === String(selectedClassId)) ?? null,
    [selectedClassId, classes]
  );

  const activeScope =
    selectedClassId !== 'all' ? classScopes[String(selectedClassId)] ?? null : null;

  const filteredClasses = useMemo(
    () => (selectedClass ? [selectedClass] : classes),
    [selectedClass, classes]
  );

  const classOptions = useMemo(
    () =>
      classes.map((c) => ({
        id: c.id,
        label: c.section ? `${c.class_name} (${c.section})` : c.class_name,
      })),
    [classes]
  );

  const stats = useMemo(
    () =>
      selectedClass
        ? [
            { label: 'Students', value: selectedClass.total_students ?? 0 },
            { label: 'Classes', value: 1 },
            { label: 'Quests', value: selectedClass.active_quests ?? 0 },
            { label: 'Groups', value: selectedClass.total_groups ?? 0 },
          ]
        : [
            { label: 'Students', value: summary?.student_count ?? 0 },
            { label: 'Classes', value: summary?.class_count ?? 0 },
            { label: 'Quests', value: summary?.quest_count ?? 0 },
            { label: 'Groups', value: summary?.group_count ?? 0 },
          ],
    [selectedClass, summary]
  );

  const filteredPending = useMemo(
    () =>
      selectedClassId === 'all'
        ? pending
        : activeScope
          ? pending.filter(
              (s) =>
                activeScope.groupIds.has(s.group) ||
                activeScope.studentIds.has(s.student) ||
                (s.student_name &&
                  activeScope.studentNames.has(s.student_name.trim().toLowerCase())) ||
                (s.student_username &&
                  activeScope.studentNames.has(s.student_username.trim().toLowerCase()))
            )
          : [],
    [selectedClassId, pending, activeScope]
  );

  const filteredRecent = useMemo(() => {
    const allRecent = summary?.recent_activity ?? [];
    return (
      selectedClassId === 'all'
        ? allRecent
        : activeScope
          ? allRecent.filter((ev) =>
              activeScope.studentNames.has(ev.student_full_name.trim().toLowerCase())
            )
          : []
    ).slice(0, 4);
  }, [summary?.recent_activity, selectedClassId, activeScope]);

  const waiting = filteredPending.length;
  const waitingNames = useMemo(
    () =>
      Array.from(
        new Set(filteredPending.map((s) => s.student_name || s.student_username))
      ).slice(0, 3),
    [filteredPending]
  );

  // Pulse animation only while focused and submissions are waiting
  useEffect(() => {
    if (!isFocused || waiting <= 0) {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
      return;
    }

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1350,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 1350,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();
    return () => pulseLoop.stop();
  }, [isFocused, waiting, pulseAnim]);

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadEverything(true);
    if (selectedClassId !== 'all') {
      await fetchClassScope(selectedClassId);
    }
    setIsRefreshing(false);
  }

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <TeacherBackground />
        <BlockLoader />
      </View>
    );
  }

  const cardPulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.014],
  });

  const haloPulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.99, 1.028],
  });

  const haloPulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.22, 0.55, 0.22],
  });

  const dotPulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1.35],
  });

  const shimmerTranslateX = shimmerAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: [-260, 380],
  });

  return (
    <View style={styles.screen}>
      <TeacherBackground />

      <TeacherHeader
        classes={classOptions}
        selectedClassId={selectedClassId}
        onSelectClass={setSelectedClassId}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 28) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={BROWN} />
        }
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {/* ---------- 1. What needs me right now (Glowing Tag + Pulse Hero Card) ---------- */}
        <FadeIn>
          <View style={styles.heroOuter} {...target('home-hero')}>
            {waiting > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.heroPulseAura,
                  {
                    opacity: haloPulseOpacity,
                    transform: [{ scale: haloPulseScale }],
                  },
                ]}
              />
            ) : null}

            <Animated.View
              style={[
                styles.heroGlowWrap,
                waiting > 0 && { transform: [{ scale: cardPulseScale }] },
              ]}
            >
              <View style={styles.hero}>
                <View style={styles.heroHeaderRow}>
                  <View
                    style={[
                      styles.statusTagGlow,
                      waiting > 0 && styles.statusTagGlowActive,
                    ]}
                  >
                    <View
                      style={[
                        styles.statusTagPill,
                        waiting > 0 && styles.statusTagPillActive,
                      ]}
                    >
                      <Animated.View
                        style={[
                          styles.statusDot,
                          {
                            backgroundColor: waiting > 0 ? TAG_DOT : GREEN,
                            transform: waiting > 0 ? [{ scale: dotPulseScale }] : [],
                          },
                        ]}
                      />
                      <Text style={styles.heroLabel}>
                        {waiting > 0 ? 'NEEDS YOUR REVIEW' : 'ALL CAUGHT UP'}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.heroRow}>
                  {waiting > 0 ? (
                    <View style={styles.heroCountRow}>
                      <CountUp
                        key={`waiting-${selectedClassId}-${waiting}`}
                        value={waiting}
                        style={styles.heroCount}
                      />
                      <Text style={styles.heroCountText}>
                        {waiting === 1 ? 'submission waiting' : 'submissions waiting'}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.heroCountRow}>
                      <Pop key={`caught-up-${selectedClassId}`}>
                        <View style={styles.heroCheck}>
                          <Ionicons name="checkmark" size={22} color="#fff" />
                        </View>
                      </Pop>
                      <Text style={styles.heroCountText}>
                        {selectedClass
                          ? `No submissions waiting in ${selectedClass.class_name}`
                          : 'No submissions to review'}
                      </Text>
                    </View>
                  )}

                  {waiting > 0 ? (
                    <View style={styles.avatarStack}>
                      {waitingNames.map((n, i) => (
                        <Pop key={`${selectedClassId}-${n}`} delay={200 + i * 80}>
                          <View
                            style={[
                              styles.stackAvatar,
                              {
                                backgroundColor: AVATAR_TINTS[i % 3].bg,
                                marginLeft: i === 0 ? 0 : -10,
                                zIndex: i + 1,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.stackAvatarText,
                                { color: AVATAR_TINTS[i % 3].fg },
                              ]}
                            >
                              {n.charAt(0).toUpperCase()}
                            </Text>
                          </View>
                        </Pop>
                      ))}
                    </View>
                  ) : null}
                </View>

                <PressableScale
                  style={styles.heroButton}
                  scaleTo={0.97}
                  onPress={() => router.navigate('/(teacher)/(tabs)/submissions' as any)}
                >
                  <Text style={styles.heroButtonText}>
                    {waiting > 0 ? 'Review now' : 'View submissions'}
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color="#fff" />
                </PressableScale>
              </View>
            </Animated.View>
          </View>
        </FadeIn>

        {/* ---------- 2. Quick numbers (4 Dynamic Glowing Dark Stat Tiles) ---------- */}
        <View style={styles.statsRow} {...target('home-stats')}>
          {stats.map((s, i) => (
            <FadeIn key={s.label} delay={120 + i * 70} style={styles.statTile}>
              <CountUp
                key={`${s.label}-${selectedClassId}-${s.value}`}
                value={s.value}
                style={styles.statNumber}
                delay={100 + i * 50}
              />
              <Text style={styles.statLabel}>{s.label}</Text>
            </FadeIn>
          ))}
        </View>

        {/* ---------- 3. Primary Create New Quest CTA (Frosted Animated Glass) ---------- */}
        <FadeIn delay={280}>
          <PressableScale
            style={styles.createQuestShadowWrap}
            scaleTo={0.97}
            onPress={() => router.push('/(teacher)/create-quest' as any)}
            {...target('home-actions')}
          >
            <View style={styles.createQuestFrosted}>
              {Platform.OS === 'ios' && (
                <BlurView
                  intensity={45}
                  tint="light"
                  style={StyleSheet.absoluteFill}
                />
              )}
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: CREATE_FROST_TINT }]}
              />

              <Animated.View
                pointerEvents="none"
                style={[
                  styles.shimmerBeamWrap,
                  { transform: [{ translateX: shimmerTranslateX }, { rotate: '18deg' }] },
                ]}
              >
                <LinearGradient
                  colors={[
                    'rgba(255, 255, 255, 0)',
                    'rgba(255, 255, 255, 0.55)',
                    'rgba(255, 255, 255, 0)',
                  ]}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>

              <View style={styles.createPlusBadge}>
                <Ionicons name="add" size={20} color={CREATE_BTN_FG} />
              </View>
              <Text style={styles.createQuestText}>Create New Quest</Text>
            </View>
          </PressableScale>
        </FadeIn>

        {/* ---------- 4. My classes ---------- */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionHeaderInline}>
            {selectedClass ? 'Selected class' : 'My classes'}
          </Text>
          <TouchableOpacity
            onPress={() => router.push('/(teacher)/manage-classes' as any)}
            hitSlop={8}
          >
            <Text style={styles.viewAll}>Manage →</Text>
          </TouchableOpacity>
        </View>

        {filteredClasses.length === 0 ? (
          <Text style={styles.emptyText}>No classes yet.</Text>
        ) : (
          filteredClasses.map((c, ci) => (
            <FadeIn key={c.id} delay={360 + Math.min(ci, 5) * 90}>
              <PressableScale
                style={styles.classCard}
                scaleTo={0.97}
                onPress={() => router.push(`/(teacher)/class/${c.id}` as any)}
              >
                <View style={styles.classTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.className} numberOfLines={1}>
                      {c.class_name}
                    </Text>
                    {c.section ? (
                      <Text style={styles.classSection}>Section {c.section}</Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={T('#B8A671')} />
                </View>

                <View style={styles.classChips}>
                  <View style={[styles.chip, { backgroundColor: TINT_GOLD.bg }]}>
                    <Ionicons name="restaurant" size={13} color={TINT_GOLD.fg} />
                    <Text style={[styles.chipText, { color: TINT_GOLD.fg }]}>
                      {c.active_quests} active {c.active_quests === 1 ? 'quest' : 'quests'}
                    </Text>
                  </View>

                  <View style={[styles.chip, { backgroundColor: TINT_BLUE.bg }]}>
                    <Ionicons name="people" size={13} color={TINT_BLUE.fg} />
                    <Text style={[styles.chipText, { color: TINT_BLUE.fg }]}>
                      {c.total_students} {c.total_students === 1 ? 'student' : 'students'}
                    </Text>
                  </View>

                  <View style={[styles.chip, { backgroundColor: TINT_ROSE.bg }]}>
                    <Ionicons name="albums" size={13} color={TINT_ROSE.fg} />
                    <Text style={[styles.chipText, { color: TINT_ROSE.fg }]}>
                      {c.total_groups} {c.total_groups === 1 ? 'group' : 'groups'}
                    </Text>
                  </View>
                </View>
              </PressableScale>
            </FadeIn>
          ))
        )}

        {/* ---------- 5. What happened lately ---------- */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionHeaderInline}>Recent activity</Text>
          <TouchableOpacity
            onPress={() => router.push('/(teacher)/submissions-list' as any)}
            hitSlop={8}
          >
            <Text style={styles.viewAll}>View all →</Text>
          </TouchableOpacity>
        </View>

        {filteredRecent.length === 0 ? (
          <Text style={styles.emptyText}>
            {selectedClass
              ? `No recent activity for ${selectedClass.class_name}.`
              : 'Nothing yet.'}
          </Text>
        ) : (
          <FadeIn key={`recent-${selectedClassId}`} delay={200}>
            <View style={styles.activityCard}>
              {filteredRecent.map((event, idx) => {
                const icon = activityIcon(event.type);
                return (
                  <View
                    key={`${event.student_full_name}-${event.timestamp}-${idx}`}
                    style={[
                      styles.activityRow,
                      idx === filteredRecent.length - 1 && { borderBottomWidth: 0 },
                    ]}
                  >
                    <View style={[styles.activityIcon, { backgroundColor: icon.color }]}>
                      <Ionicons name={icon.name} size={13} color="#fff" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.activityStudent} numberOfLines={1}>
                        {event.student_full_name}
                      </Text>
                      <Text style={styles.activityDescription} numberOfLines={2}>
                        {event.description}
                      </Text>
                    </View>
                    <Text style={styles.activityTime}>{timeAgo(event.timestamp)}</Text>
                  </View>
                );
              })}
            </View>
          </FadeIn>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'transparent' },
  scrollContent: { paddingHorizontal: 18, paddingTop: 4 },
  error: { color: '#B3261E', marginBottom: 12, fontSize: 13 },
  emptyText: { color: T('#8A6A2A'), fontStyle: 'italic', marginBottom: 12 },

  heroOuter: { position: 'relative', marginTop: 4, marginBottom: 14 },
  heroPulseAura: { ...StyleSheet.absoluteFillObject, borderRadius: 26, backgroundColor: HERO_GLOW },
  heroGlowWrap: { borderRadius: 24, shadowColor: HERO_GLOW, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.45, shadowRadius: 14, elevation: 8 },
  hero: { backgroundColor: HERO_BG, borderRadius: 24, padding: 18, gap: 12, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.42)' },
  heroHeaderRow: { flexDirection: 'row', alignItems: 'center' },
  statusTagGlow: { borderRadius: 999 },
  statusTagGlowActive: { shadowColor: TAG_GLOW, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.85, shadowRadius: 10, elevation: 6 },
  statusTagPill: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(255, 255, 255, 0.55)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.80)' },
  statusTagPillActive: { backgroundColor: 'rgba(255, 255, 255, 0.72)', borderColor: '#FFFFFF' },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  heroLabel: { color: DARK, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroCountRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  heroCount: { color: DARK, fontSize: 44, fontWeight: '900', lineHeight: 48 },
  heroCountText: { color: DARK, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  heroCheck: { width: 40, height: 40, borderRadius: 20, backgroundColor: HERO_BTN_BG, alignItems: 'center', justifyContent: 'center' },
  avatarStack: { flexDirection: 'row' },
  stackAvatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: HERO_BG, alignItems: 'center', justifyContent: 'center' },
  stackAvatarText: { fontSize: 12, fontWeight: '800' },
  heroButton: { height: 46, borderRadius: 14, backgroundColor: HERO_BTN_BG, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  heroButtonText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  statTile: { flex: 1, backgroundColor: STAT_TILE_BG, borderRadius: 16, paddingVertical: 15, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)', shadowColor: STAT_TILE_GLOW, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.35, shadowRadius: 10, elevation: 6 },
  statNumber: { fontSize: 23, fontWeight: '800', color: '#fff' },
  statLabel: { fontSize: 11, fontWeight: '600', color: '#D5DFDE' },

  createQuestShadowWrap: { borderRadius: 16, marginBottom: 6, shadowColor: CREATE_BTN_GLOW, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.45, shadowRadius: 12, elevation: 7 },
  createQuestFrosted: { overflow: 'hidden', borderRadius: 16, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.78)' },
  shimmerBeamWrap: { position: 'absolute', top: -30, bottom: -30, width: 90 },
  createPlusBadge: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255, 255, 255, 0.55)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.85)', alignItems: 'center', justifyContent: 'center' },
  createQuestText: { fontSize: 15, fontWeight: '900', color: CREATE_BTN_FG },

  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, marginBottom: 10 },
  sectionHeaderInline: { fontSize: 16, fontWeight: '900', color: DARK },
  viewAll: { fontSize: 13, fontWeight: '700', color: TERRACOTTA },

  classCard: { backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 10, gap: 12 },
  classTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  className: { fontSize: 16, fontWeight: '900', color: DARK },
  classSection: { fontSize: 12, color: T('#8A6A2A'), marginTop: 2, fontWeight: '600' },
  classChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 11, fontWeight: '800' },

  activityCard: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 14 },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(58,43,26,0.08)' },
  activityIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  activityStudent: { fontWeight: '800', color: DARK, fontSize: 13 },
  activityDescription: { fontSize: 12, color: T('#8A6A2A'), marginTop: 1 },
  activityTime: { fontSize: 11, color: '#999' },
});