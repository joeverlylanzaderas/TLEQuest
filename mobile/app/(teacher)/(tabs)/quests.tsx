// mobile/app/(teacher)/(tabs)/quests.tsx
import React, { useState, useCallback, useMemo } from 'react';
import {
  InteractionManager,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { T, activeTheme } from '../../../src/theme/theme';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getMyQuests } from '../../../src/api/quests';
import { getMyClasses } from '../../../src/api/classrooms';
import { getAssignmentsForQuest } from '../../../src/api/assignments';
import { Quest } from '../../../src/types/quests';
import { ClassSummary } from '../../../src/types/classrooms';
import { getSwr, setSwr, isSwrFresh } from '../../../src/utils/swrCache';
import TeacherHeader from '../../../src/components/TeacherHeader';
import { TeacherBackground } from '../../../src/components/TeacherBackground';
import { useCoachTarget, useScreenTour } from '../../../src/components/CoachTour';
import { FadeIn, PressableScale } from '../../../src/components/Motion';
import QuestCover from '../../../src/components/QuestCover';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import BlockLoader from '../../../src/components/BlockLoader';

const GOLD = T('#EBB852');
const BROWN = T('#5C2C16');
const DARK = T('#3A2B1A');

const IS_SCHOOL = activeTheme === 'school';
const ACCENT = IS_SCHOOL ? '#15366B' : '#9E3B33';
const CTA_BG = IS_SCHOOL ? '#15366B' : GOLD;
const CTA_FG = IS_SCHOOL ? '#FFFFFF' : DARK;
const CTA_GLOW = IS_SCHOOL ? '#5B8FD9' : '#EBB852';

const CLASS_BADGES = [
  { bg: '#D6E6F8', fg: '#1F4D7A' },
  { bg: '#CDE7D3', fg: '#1F5A35' },
  { bg: '#FFF1C7', fg: '#6B4A00' },
  { bg: '#FBD9DF', fg: '#9F1239' },
  { bg: '#E4D3F2', fg: '#4B2A70' },
];

type SortKey = 'newest' | 'oldest' | 'title' | 'due';
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'newest', label: 'Newest first' },
  { key: 'oldest', label: 'Oldest first' },
  { key: 'title', label: 'Title A to Z' },
  { key: 'due', label: 'Due soonest' },
];

interface QuestDates {
  assigned: string | null;
  due: string | null;
}

interface QuestsCache {
  quests: Quest[];
  classes: ClassSummary[];
  questDates: Record<number, QuestDates>;
}

const CACHE_KEY = 'teacher:quests';

function formatDate(iso: string | null): string {
  if (!iso) return 'Not yet assigned';
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function TeacherQuestLibrary() {
  const router = useRouter();
  const target = useCoachTarget();
  useScreenTour('teacher-quests');

  const initialCache = getSwr<QuestsCache>(CACHE_KEY);
  const [quests, setQuests] = useState<Quest[]>(initialCache?.quests ?? []);
  const [classes, setClasses] = useState<ClassSummary[]>(initialCache?.classes ?? []);
  const [questDates, setQuestDates] = useState<Record<number, QuestDates>>(
    initialCache?.questDates ?? {}
  );
  const [isLoading, setIsLoading] = useState(!initialCache);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  // ---- Class filter — null means "All" ----
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);

  // ---- Sort: newest quest first by default ----
  const [sortKey, setSortKey] = useState<SortKey>('newest');
  const [sortOpen, setSortOpen] = useState(false);

  const loadAll = useCallback(async (force = false) => {
    if (!force && isSwrFresh(CACHE_KEY)) return;
    setError('');
    try {
      const [allQuests, allClasses] = await Promise.all([
        getMyQuests(),
        getMyClasses(),
      ]);
      setQuests(allQuests);
      setClasses(allClasses);

      const datesEntries = await Promise.all(
        allQuests.map(async (quest) => {
          try {
            const assignments = await getAssignmentsForQuest(quest.id);
            if (assignments.length === 0) {
              return [quest.id, { assigned: null, due: null }] as const;
            }
            const earliestCreated = assignments.reduce((earliest, a) =>
              new Date(a.created_at) < new Date(earliest) ? a.created_at : earliest, assignments[0].created_at);
            const dueDates = assignments.map((a) => a.due_date).filter((d): d is string => !!d);
            const earliestDue = dueDates.length > 0
              ? dueDates.reduce((earliest, d) => new Date(d) < new Date(earliest) ? d : earliest, dueDates[0])
              : null;
            return [quest.id, { assigned: earliestCreated, due: earliestDue }] as const;
          } catch {
            return [quest.id, { assigned: null, due: null }] as const;
          }
        })
      );
      const datesMap = Object.fromEntries(datesEntries);
      setQuestDates(datesMap);
      setSwr<QuestsCache>(CACHE_KEY, {
        quests: allQuests,
        classes: allClasses,
        questDates: datesMap,
      });
    } catch {
      if (!getSwr<QuestsCache>(CACHE_KEY)) {
        setError('Could not load quests. Pull down to try again.');
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const task = InteractionManager.runAfterInteractions(() => {
        loadAll(false).finally(() => setIsLoading(false));
      });
      return () => task.cancel();
    }, [loadAll])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadAll(true);
    setIsRefreshing(false);
  }

  const classOptions = useMemo(
    () =>
      classes.map((c) => ({
        id: c.id,
        label: c.section ? `${c.class_name} (${c.section})` : c.class_name,
      })),
    [classes]
  );

  const handleHeaderSelectClass = useCallback((id: number | string) => {
    setSelectedClassId(id === 'all' ? null : Number(id));
  }, []);

  const classInfoById = useMemo(() => {
    const map = new Map<number, { name: string; bg: string; fg: string }>();
    classes.forEach((c, index) => {
      const badge = CLASS_BADGES[index % CLASS_BADGES.length];
      map.set(c.id, { name: c.class_name, bg: badge.bg, fg: badge.fg });
    });
    return map;
  }, [classes]);

  const classInfoFor = useCallback(
    (classIds: number[]) =>
      classIds.map(
        (id) =>
          classInfoById.get(id) ?? {
            name: 'Unknown Class',
            bg: CLASS_BADGES[0].bg,
            fg: CLASS_BADGES[0].fg,
          }
      ),
    [classInfoById]
  );

  const visibleQuests = useMemo(() => {
    const filtered =
      selectedClassId === null
        ? quests
        : quests.filter((q) => q.classes.includes(selectedClassId));

    const createdTime = (q: Quest) => new Date(q.created_at).getTime();
    return [...filtered].sort((a, b) => {
      if (sortKey === 'oldest') return createdTime(a) - createdTime(b) || a.id - b.id;
      if (sortKey === 'title') return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      if (sortKey === 'due') {
        const da = questDates[a.id]?.due ? new Date(questDates[a.id]!.due as string).getTime() : Infinity;
        const db = questDates[b.id]?.due ? new Date(questDates[b.id]!.due as string).getTime() : Infinity;
        return da === db ? createdTime(b) - createdTime(a) : da - db;
      }
      return createdTime(b) - createdTime(a) || b.id - a.id;
    });
  }, [quests, selectedClassId, sortKey, questDates]);

  const sortLabel = SORT_OPTIONS.find((o) => o.key === sortKey)!.label;

  return (
    <View style={styles.screen}>
      <TeacherBackground />

      <TeacherHeader
        classes={classOptions}
        selectedClassId={selectedClassId ?? 'all'}
        onSelectClass={handleHeaderSelectClass}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={BROWN} />}
      >
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.pageTitle}>Quests</Text>
            <Text style={styles.pageSub}>{quests.length} in your library</Text>
          </View>
          <View {...target('quests-new')}>
            <PressableScale
              style={styles.createButton}
              scaleTo={0.94}
              onPress={() => router.push('/(teacher)/create-quest' as any)}
            >
              <Ionicons name="add" size={18} color={CTA_FG} />
              <Text style={styles.createButtonText}>New quest</Text>
            </PressableScale>
          </View>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {/* ---- Class filter row ---- */}
        {classes.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterRow}>
            <TouchableOpacity
              style={[styles.filterPill, selectedClassId === null && styles.filterPillActive]}
              onPress={() => setSelectedClassId(null)}
            >
              <Text style={[styles.filterPillText, selectedClassId === null && styles.filterPillTextActive]}>
                All ({quests.length})
              </Text>
            </TouchableOpacity>
            {classes.map((c) => {
              const count = quests.filter((q) => q.classes.includes(c.id)).length;
              const isActive = selectedClassId === c.id;
              return (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.filterPill, isActive && styles.filterPillActive]}
                  onPress={() => setSelectedClassId(c.id)}
                >
                  <Text style={[styles.filterPillText, isActive && styles.filterPillTextActive]}>
                    {c.class_name} ({count})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* ---- Sort ---- */}
        {quests.length > 1 && (
          <View style={styles.sortWrap}>
            <TouchableOpacity style={styles.sortButton} onPress={() => setSortOpen((o) => !o)} accessibilityRole="button" accessibilityLabel="Sort quests">
              <Ionicons name="swap-vertical" size={14} color={DARK} />
              <Text style={styles.sortButtonText}>Sort: {sortLabel}</Text>
              <Ionicons name={sortOpen ? 'chevron-up' : 'chevron-down'} size={14} color={DARK} />
            </TouchableOpacity>
            {sortOpen && (
              <View style={styles.sortMenu}>
                {SORT_OPTIONS.map((o) => (
                  <TouchableOpacity key={o.key} style={styles.sortItem} onPress={() => { setSortKey(o.key); setSortOpen(false); }}>
                    <Text style={[styles.sortItemText, o.key === sortKey && { color: ACCENT }]}>{o.label}</Text>
                    {o.key === sortKey ? <Ionicons name="checkmark" size={16} color={ACCENT} /> : null}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        )}

        {isLoading ? (
          <View style={{ marginTop: 20 }}><BlockLoader /></View>
        ) : visibleQuests.length === 0 ? (
          <Text style={styles.emptyText}>
            {quests.length === 0
              ? 'No quests yet. Tap "New quest" to add one.'
              : 'No quests for this class yet.'}
          </Text>
        ) : (
          visibleQuests.map((quest, qi) => {
            const classInfoList = classInfoFor(quest.classes);
            const dates = questDates[quest.id] || { assigned: null, due: null };
            return (
              <FadeIn key={quest.id} delay={Math.min(qi, 4) * 45}>
                <View {...(qi === 0 ? target('quests-first') : {})}>
                  <PressableScale
                    style={styles.questCard}
                    scaleTo={0.97}
                    onPress={() => router.push(`/(teacher)/quest/${quest.id}` as any)}
                  >
                    {quest.cover_image_url ? (
                      <QuestCover url={quest.cover_image_url} style={styles.cover} />
                    ) : null}
                    <View style={styles.cardTopRow}>
                      <Text style={styles.questTitle} numberOfLines={2}>{quest.title}</Text>
                      <Ionicons name="chevron-forward" size={18} color={T('#B8A671')} />
                    </View>
                    {quest.description ? <Text style={styles.questDescription} numberOfLines={2}>{quest.description}</Text> : null}

                    <View style={styles.classBadgeRow}>
                      {classInfoList.map((info, idx) => (
                        <View key={idx} style={[styles.classBadge, { backgroundColor: info.bg }]}>
                          <Text style={[styles.classBadgeText, { color: info.fg }]}>{info.name}</Text>
                        </View>
                      ))}
                      <View style={[styles.statusBadge, quest.is_published ? styles.statusPublished : styles.statusDraft]}>
                        <Text style={[styles.statusBadgeText, { color: quest.is_published ? '#166534' : '#6B7280' }]}>
                          {quest.is_published ? '● Published' : '● Draft'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.datesRow}>
                      <View style={styles.dateRow}>
                        <Ionicons name="calendar-outline" size={13} color={T('#8A6A2A')} />
                        <Text style={styles.dateLabel}>Assigned {formatDate(dates.assigned)}</Text>
                      </View>
                      <View style={styles.dateRow}>
                        <Ionicons name="time-outline" size={13} color={T('#8A6A2A')} />
                        <Text style={styles.dateLabel}>Due {formatDate(dates.due)}</Text>
                      </View>
                    </View>
                  </PressableScale>
                </View>
              </FadeIn>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  scrollContent: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: NAV_CLEARANCE },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  pageTitle: { fontSize: 22, fontWeight: '900', color: DARK },
  pageSub: { fontSize: 12, color: T('#8A6A2A'), marginTop: 2, fontWeight: '600' },
  errorText: { color: '#B3261E', marginBottom: 12, fontSize: 13 },
  emptyText: { fontSize: 13, color: T('#8A6A2A'), marginTop: 16, textAlign: 'center', fontStyle: 'italic' },

  createButton: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: CTA_BG, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', shadowColor: CTA_GLOW, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 8, elevation: 5 },
  createButtonText: { color: CTA_FG, fontSize: 13, fontWeight: '800' },

  filterScroll: { marginBottom: 14 },
  filterRow: { gap: 8, paddingRight: 8 },
  filterPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1, borderColor: T('#EADEC9') },
  filterPillActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  filterPillText: { fontSize: 12, fontWeight: '700', color: DARK },
  filterPillTextActive: { color: '#fff' },

  sortWrap: { marginBottom: 14, alignItems: 'flex-start' },
  sortButton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.92)', borderWidth: 1, borderColor: T('#EADEC9'), borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  sortButtonText: { fontSize: 12, fontWeight: '700', color: DARK },
  sortMenu: { alignSelf: 'stretch', backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: T('#EADEC9'), marginTop: 6, paddingVertical: 4 },
  sortItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 },
  sortItemText: { fontSize: 13, fontWeight: '700', color: DARK },

  questCard: { backgroundColor: '#fff', borderRadius: 18, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: 'rgba(58,43,26,0.06)' },
  cover: { width: '100%', aspectRatio: 16 / 7, borderRadius: 12, marginBottom: 12 },
  cardTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 4 },
  questTitle: { flex: 1, fontSize: 16, fontWeight: '900', color: DARK },
  questDescription: { fontSize: 12, color: '#666', marginBottom: 10, lineHeight: 17 },
  classBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  classBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  classBadgeText: { fontSize: 11, fontWeight: '800' },
  statusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  datesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, borderTopWidth: 1, borderTopColor: 'rgba(58,43,26,0.08)', paddingTop: 10 },
  statusPublished: { backgroundColor: '#DCFCE7' },
  statusDraft: { backgroundColor: '#F3F4F6' },
  statusBadgeText: { fontSize: 11, fontWeight: '800' },
  dateRow: { flexDirection: 'row', alignItems: 'center' },
  dateLabel: { fontSize: 11, color: T('#8A6A2A'), marginLeft: 4, fontWeight: '600' },
});