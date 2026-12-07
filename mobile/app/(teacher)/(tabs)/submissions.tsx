// mobile/app/(teacher)/(tabs)/submissions.tsx
import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, RefreshControl,
  StyleSheet, TextInput, Modal, InteractionManager,
} from 'react-native';
import { T, activeTheme } from '../../../src/theme/theme';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getMyClasses, getClassGroups } from '../../../src/api/classrooms';
import { getSubmissions } from '../../../src/api/submissions';
import { ClassSummary } from '../../../src/types/classrooms';
import { Submission } from '../../../src/types/submissions';
import { getSwr, setSwr, isSwrFresh } from '../../../src/utils/swrCache';
import TeacherHeader from '../../../src/components/TeacherHeader';
import { TeacherBackground } from '../../../src/components/TeacherBackground';
import { FadeIn, PressableScale } from '../../../src/components/Motion';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import { useCoachTarget, useScreenTour } from '../../../src/components/CoachTour';
import CachedImage from '../../../src/components/CachedImage';
import BlockLoader from '../../../src/components/BlockLoader';

const CREAM = T('#F5EDD8');
const BROWN = T('#5C2C16');
const DARK = T('#3A2B1A');
const IS_SCHOOL = activeTheme === 'school';
const ACCENT = IS_SCHOOL ? '#15366B' : '#9E3B33';

type Status = 'all' | 'pending' | 'reviewed';
type PickerKind = 'class' | 'group' | 'status' | null;

interface GroupInfo {
  id: number;
  name: string;
  classId: number;
}

interface SubmissionsCache {
  submissions: Submission[];
  classes: ClassSummary[];
  groups: GroupInfo[];
}

const CACHE_KEY = 'teacher:submissions';

function timeAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export default function TeacherSubmissions() {
  const router = useRouter();
  const target = useCoachTarget();
  useScreenTour('teacher-review');

  const initialCache = getSwr<SubmissionsCache>(CACHE_KEY);
  const [submissions, setSubmissions] = useState<Submission[]>(initialCache?.submissions ?? []);
  const [classes, setClasses] = useState<ClassSummary[]>(initialCache?.classes ?? []);
  const [groups, setGroups] = useState<GroupInfo[]>(initialCache?.groups ?? []);
  const [classId, setClassId] = useState<number | null>(null);
  const [groupId, setGroupId] = useState<number | null>(null);
  const [status, setStatus] = useState<Status>('pending');
  const [search, setSearch] = useState('');
  const [picker, setPicker] = useState<PickerKind>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [isLoading, setIsLoading] = useState(!initialCache);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (force = false) => {
    if (!force && isSwrFresh(CACHE_KEY)) return;
    setError('');
    try {
      const [s, c] = await Promise.all([getSubmissions(), getMyClasses()]);
      const perClass = await Promise.all(
        c.map(async (cl) => {
          try {
            const g = await getClassGroups(cl.id);
            return g.map((x) => ({
              id: x.id,
              name: x.group_name || `Group ${x.group_number}`,
              classId: cl.id,
            }));
          } catch {
            return [] as GroupInfo[];
          }
        })
      );
      const flatGroups = perClass.flat();
      setSubmissions(s);
      setClasses(c);
      setGroups(flatGroups);
      setSwr<SubmissionsCache>(CACHE_KEY, { submissions: s, classes: c, groups: flatGroups });
    } catch (e: any) {
      if (!getSwr<SubmissionsCache>(CACHE_KEY)) {
        setError(e?.response?.data?.detail || 'Could not load submissions.');
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const task = InteractionManager.runAfterInteractions(() => {
        load(false).finally(() => setIsLoading(false));
      });
      return () => task.cancel();
    }, [load])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await load(true);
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
    setClassId(id === 'all' ? null : Number(id));
    setGroupId(null);
  }, []);

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const groupsForPicker = useMemo(
    () => groups.filter((g) => classId === null || g.classId === classId),
    [groups, classId]
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return submissions.filter((s) => {
      const g = groupById.get(s.group);
      if (classId !== null && g?.classId !== classId) return false;
      if (groupId !== null && s.group !== groupId) return false;
      if (status === 'pending' && s.is_reviewed) return false;
      if (status === 'reviewed' && !s.is_reviewed) return false;
      if (q && !`${s.quest_title} ${s.group_name} ${s.student_username} ${s.student_name ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [submissions, groupById, classId, groupId, status, search]);

  const pendingCount = useMemo(() => submissions.filter((s) => !s.is_reviewed).length, [submissions]);
  const reviewedCount = submissions.length - pendingCount;

  function clearFilters() {
    setClassId(null);
    setGroupId(null);
    setStatus('pending');
    setSearch('');
  }

  const classLabel = classId !== null ? classById.get(classId)?.class_name ?? 'Class' : 'All classes';
  const groupLabel = groupId !== null ? groupById.get(groupId)?.name ?? 'Group' : 'All groups';

  const options: { key: string; label: string; selected: boolean; onPick: () => void }[] =
    picker === 'class'
      ? [
          { key: 'all', label: 'All classes', selected: classId === null, onPick: () => { setClassId(null); setGroupId(null); } },
          ...classes.map((c) => ({
            key: String(c.id),
            label: c.class_name,
            selected: classId === c.id,
            onPick: () => { setClassId(c.id); setGroupId(null); },
          })),
        ]
      : picker === 'group'
        ? [
            { key: 'all', label: 'All groups', selected: groupId === null, onPick: () => setGroupId(null) },
            ...groupsForPicker.map((g) => ({
              key: String(g.id),
              label: classId === null ? `${g.name} (${classById.get(g.classId)?.class_name ?? ''})` : g.name,
              selected: groupId === g.id,
              onPick: () => setGroupId(g.id),
            })),
          ]
        : picker === 'status'
          ? (['pending', 'reviewed', 'all'] as Status[]).map((k) => ({
              key: k,
              label: k === 'pending' ? 'Needs review' : k === 'reviewed' ? 'Reviewed' : 'All status',
              selected: status === k,
              onPick: () => setStatus(k),
            }))
          : [];

  return (
    <View style={styles.screen}>
      <TeacherBackground />

      <TeacherHeader
        classes={classOptions}
        selectedClassId={classId ?? 'all'}
        onSelectClass={handleHeaderSelectClass}
      />

      {isLoading ? (
        <View style={styles.centered}>
          <BlockLoader />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={BROWN} />}
        >
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Text style={styles.pageTitle}>Review</Text>

          <View style={styles.segment} {...target('review-tabs')}>
            {([
              { k: 'pending', label: 'To review', n: pendingCount },
              { k: 'reviewed', label: 'Reviewed', n: reviewedCount },
              { k: 'all', label: 'All', n: submissions.length },
            ] as { k: Status; label: string; n: number }[]).map((t) => (
              <TouchableOpacity
                key={t.k}
                style={[styles.segBtn, status === t.k && styles.segBtnOn]}
                onPress={() => setStatus(t.k)}
                activeOpacity={0.8}
              >
                <Text style={[styles.segText, status === t.k && styles.segTextOn]} numberOfLines={1}>
                  {t.label} {t.n}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.searchRow} {...target('review-search')}>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color={T('#8A6A2A')} />
              <TextInput
                style={styles.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Search quest, group, or student"
                placeholderTextColor={T('#9E8B6C')}
                autoCorrect={false}
              />
              {search ? (
                <TouchableOpacity onPress={() => setSearch('')} accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={18} color={T('#8A6A2A')} />
                </TouchableOpacity>
              ) : null}
            </View>
            <TouchableOpacity
              style={[styles.filterBtn, (showFilters || classId !== null || groupId !== null) && styles.filterBtnOn]}
              onPress={() => setShowFilters((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Filter by class or group"
            >
              <Ionicons name="options-outline" size={20} color={showFilters || classId !== null || groupId !== null ? '#fff' : DARK} />
              <Text style={[styles.filterBtnText, (showFilters || classId !== null || groupId !== null) && { color: '#fff' }]}>Filter</Text>
            </TouchableOpacity>
          </View>

          {showFilters ? (
            <View style={styles.filterRow}>
              <TouchableOpacity
                style={[styles.dropdown, classId !== null && styles.dropdownActive]}
                onPress={() => setPicker('class')}
              >
                <Text style={[styles.dropdownText, classId !== null && styles.dropdownTextActive]} numberOfLines={1}>
                  {classLabel}
                </Text>
                <Ionicons name="chevron-down" size={14} color={classId !== null ? '#fff' : DARK} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.dropdown, groupId !== null && styles.dropdownActive]}
                onPress={() => setPicker('group')}
              >
                <Text style={[styles.dropdownText, groupId !== null && styles.dropdownTextActive]} numberOfLines={1}>
                  {groupLabel}
                </Text>
                <Ionicons name="chevron-down" size={14} color={groupId !== null ? '#fff' : DARK} />
              </TouchableOpacity>
            </View>
          ) : null}

          {classId !== null || groupId !== null || search ? (
            <View style={styles.resultRow}>
              <Text style={styles.resultText}>Showing {visible.length} of {submissions.length}</Text>
              <TouchableOpacity onPress={clearFilters} hitSlop={8}>
                <Text style={styles.clearText}>Clear</Text>
              </TouchableOpacity>
            </View>
          ) : <View style={{ height: 8 }} />}

          {visible.length === 0 ? (
            <Text style={styles.emptyText}>
              {submissions.length === 0
                ? 'No submissions yet. They appear here when a group leader submits an output.'
                : 'No submissions match these filters.'}
            </Text>
          ) : (
            visible.map((s, si) => {
              const accepted = s.classifier_result === 'ACCEPTED';
              const cls = classById.get(groupById.get(s.group)?.classId ?? -1);
              return (
                <FadeIn key={s.id} delay={Math.min(si, 4) * 45}>
                  <View {...(si === 0 ? target('review-first') : {})}>
                    <PressableScale
                      style={styles.card}
                      scaleTo={0.97}
                      onPress={() => router.push(`/(teacher)/submission/${s.id}` as any)}
                    >
                      <CachedImage uri={s.image_url} size={240} style={styles.thumb} />
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={styles.questTitle} numberOfLines={1}>{s.quest_title}</Text>
                        <Text style={styles.meta} numberOfLines={1}>
                          {s.group_name}{cls ? ` · ${cls.class_name}` : ''}
                        </Text>
                        {s.is_reviewed ? (
                          <View style={[styles.badge, { backgroundColor: '#DCF2E3' }]}>
                            <Ionicons name="checkmark-circle" size={11} color="#166B3A" />
                            <Text style={[styles.badgeText, { color: '#166B3A' }]}>Reviewed</Text>
                          </View>
                        ) : (
                          <View style={[styles.badge, { backgroundColor: accepted ? '#E3F3E9' : '#FDE9D2' }]}>
                            <Ionicons name="sparkles" size={11} color={accepted ? '#166B3A' : '#A34A0A'} />
                            <Text style={[styles.badgeText, { color: accepted ? '#166B3A' : '#A34A0A' }]}>
                              {accepted ? 'Looks complete' : 'May be incomplete'}
                            </Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.cardRight}>
                        <Text style={styles.timeText}>{timeAgo(s.submitted_at)}</Text>
                        <Ionicons name="chevron-forward" size={16} color={T('#B8A671')} />
                      </View>
                    </PressableScale>
                  </View>
                </FadeIn>
              );
            })
          )}
        </ScrollView>
      )}

      <Modal visible={picker !== null} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setPicker(null)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>
              {picker === 'class' ? 'Select class' : picker === 'group' ? 'Select group' : 'Select status'}
            </Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {options.length === 0 ? (
                <Text style={styles.emptyText}>Nothing to choose.</Text>
              ) : (
                options.map((o) => (
                  <TouchableOpacity
                    key={o.key}
                    style={styles.optionRow}
                    onPress={() => { o.onPick(); setPicker(null); }}
                  >
                    <Text style={[styles.optionText, o.selected && styles.optionTextActive]}>{o.label}</Text>
                    {o.selected && <Ionicons name="checkmark" size={20} color={ACCENT} />}
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  scrollContent: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: NAV_CLEARANCE },
  errorText: { color: '#B3261E', marginBottom: 12, fontSize: 13 },
  pageTitle: { fontSize: 22, fontWeight: '900', color: DARK, marginBottom: 12 },

  segment: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.68)', borderRadius: 14, padding: 4, marginBottom: 12, borderWidth: 1, borderColor: T('#EADEC9') },
  segBtn: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segBtnOn: { backgroundColor: ACCENT },
  segText: { fontSize: 12, fontWeight: '700', color: DARK },
  segTextOn: { color: '#fff', fontWeight: '800' },

  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 8, alignItems: 'stretch' },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.92)', borderWidth: 1, borderColor: T('#EADEC9'), borderRadius: 14, paddingHorizontal: 12, height: 46 },
  searchInput: { flex: 1, fontSize: 14, color: DARK, paddingVertical: 0 },
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.92)', borderWidth: 1, borderColor: T('#EADEC9'), borderRadius: 14, paddingHorizontal: 14, height: 46 },
  filterBtnOn: { backgroundColor: ACCENT, borderColor: ACCENT },
  filterBtnText: { fontSize: 13, fontWeight: '800', color: DARK },

  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  dropdown: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, backgroundColor: 'rgba(255,255,255,0.92)', borderWidth: 1, borderColor: T('#EADEC9'), borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  dropdownActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  dropdownText: { flex: 1, fontSize: 12, fontWeight: '700', color: DARK },
  dropdownTextActive: { color: '#fff' },

  resultRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 6 },
  resultText: { fontSize: 11, color: T('#8A6A2A'), fontWeight: '600' },
  clearText: { fontSize: 12, fontWeight: '800', color: ACCENT },
  emptyText: { color: T('#8A6A2A'), fontStyle: 'italic', textAlign: 'center', marginTop: 24, lineHeight: 20 },

  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 18, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(58,43,26,0.06)' },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: T('#EADEC9') },
  questTitle: { fontSize: 15, fontWeight: '900', color: DARK },
  meta: { fontSize: 12, color: T('#8A6A2A'), fontWeight: '600' },
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  cardRight: { alignItems: 'flex-end', gap: 6 },
  timeText: { fontSize: 11, color: '#999' },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: CREAM, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32 },
  sheetTitle: { fontSize: 16, fontWeight: '900', color: DARK, marginBottom: 10 },
  optionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(58,43,26,0.08)' },
  optionText: { fontSize: 14, color: DARK, fontWeight: '600', flex: 1 },
  optionTextActive: { color: ACCENT, fontWeight: '800' },
});