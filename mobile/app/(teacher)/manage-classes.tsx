// mobile/app/(teacher)/manage-classes.tsx
import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Alert,
  Pressable,
  InteractionManager,
} from 'react-native';
import { T, activeTheme } from '../../src/theme/theme';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { thumbUrl } from '../../src/utils/media';

import { getMyClasses, createClass, updateClass, getClassEnrollments } from '../../src/api/classrooms';
import { ClassSummary, ClassEnrollment, ClassCreatePayload, ClassUpdatePayload } from '../../src/types/classrooms';
import { getSwr, setSwr, isSwrFresh } from '../../src/utils/swrCache';
import KeyboardSafe from '../../src/components/KeyboardSafe';
import CachedImage from '../../src/components/CachedImage';
import { useToast } from '../../src/components/Toast';
import { FadeIn, PressableScale } from '../../src/components/Motion';
import TeacherHeader from '../../src/components/TeacherHeader';
import { TeacherBackground } from '../../src/components/TeacherBackground';
import { useCoachTarget, useScreenTour } from '../../src/components/CoachTour';
import { NAV_CLEARANCE } from '../../src/components/FloatingTabBar';
import BlockLoader from '../../src/components/BlockLoader';

const GOLD = T('#EBB852');
const CREAM = T('#F5EDD8');
const BROWN = T('#5C2C16');
const DARK = T('#3A2B1A');
const GREEN = '#22A455';

const IS_SCHOOL = activeTheme === 'school';
const ACCENT = IS_SCHOOL ? '#15366B' : '#9E3B33';
const CTA_BG = IS_SCHOOL ? '#15366B' : GOLD;
const CTA_FG = IS_SCHOOL ? '#FFFFFF' : DARK;
const CTA_GLOW = IS_SCHOOL ? '#5B8FD9' : '#EBB852';

const CACHE_KEY = 'teacher:classes';

export function ManageClassesScreen({ asTab = false }: { asTab?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const target = useCoachTarget();
  useScreenTour(asTab ? 'teacher-classes' : '_none');

  const initialCache = getSwr<ClassSummary[]>(CACHE_KEY);
  const [classes, setClasses] = useState<ClassSummary[]>(initialCache ?? []);
  const [headerClassId, setHeaderClassId] = useState<number | string | 'all'>('all');
  const [isLoading, setIsLoading] = useState(!initialCache);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [showFormModal, setShowFormModal] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassSummary | null>(null);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const [formClassName, setFormClassName] = useState('');
  const [formSubject, setFormSubject] = useState('');
  const [formSection, setFormSection] = useState('');
  const [formSchoolYear, setFormSchoolYear] = useState('');

  const [selectedClass, setSelectedClass] = useState<ClassSummary | null>(null);
  const [roster, setRoster] = useState<ClassEnrollment[]>([]);
  const [rosterSort, setRosterSort] = useState<'az' | 'za'>('az');
  const [isLoadingRoster, setIsLoadingRoster] = useState(false);

  const [copiedClassId, setCopiedClassId] = useState<number | null>(null);

  const loadClasses = useCallback(async (force = false) => {
    if (!force && isSwrFresh(CACHE_KEY)) return;
    setError('');
    try {
      const data = await getMyClasses();
      setClasses(data);
      setSwr(CACHE_KEY, data);
    } catch {
      if (!getSwr<ClassSummary[]>(CACHE_KEY)) {
        setError('Could not load your classes. Pull down to try again.');
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const task = InteractionManager.runAfterInteractions(() => {
        loadClasses(false).finally(() => setIsLoading(false));
      });
      return () => task.cancel();
    }, [loadClasses])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadClasses(true);
    setIsRefreshing(false);
  }

  function resetForm() {
    setFormClassName('');
    setFormSubject('');
    setFormSection('');
    setFormSchoolYear('');
  }

  function openCreateModal() {
    setEditingClass(null);
    resetForm();
    setShowFormModal(true);
  }

  function openEditModal(classItem: ClassSummary) {
    setEditingClass(classItem);
    setFormClassName(classItem.class_name);
    setFormSubject(classItem.subject);
    setFormSection(classItem.section);
    setFormSchoolYear(classItem.school_year);
    setShowFormModal(true);
  }

  async function handleSubmitForm() {
    if (!formClassName.trim() || !formSubject.trim() || !formSection.trim() || !formSchoolYear.trim()) {
      Alert.alert('Missing info', 'Please fill in all fields.');
      return;
    }

    setIsSubmittingForm(true);
    try {
      if (editingClass) {
        const payload: ClassUpdatePayload = {
          class_name: formClassName.trim(),
          subject: formSubject.trim(),
          section: formSection.trim(),
          school_year: formSchoolYear.trim(),
        };
        const updated = await updateClass(editingClass.id, payload);
        setClasses((prev) => {
          const next = prev.map((c) => (c.id === updated.id ? updated : c));
          setSwr(CACHE_KEY, next);
          return next;
        });
        if (selectedClass?.id === updated.id) {
          setSelectedClass(updated);
        }
        toast.success('Class updated');
      } else {
        const payload: ClassCreatePayload = {
          class_name: formClassName.trim(),
          subject: formSubject.trim(),
          section: formSection.trim(),
          school_year: formSchoolYear.trim(),
        };
        const created = await createClass(payload);
        setClasses((prev) => {
          const next = [created, ...prev];
          setSwr(CACHE_KEY, next);
          return next;
        });
        toast.success('Class created');
      }
      resetForm();
      setShowFormModal(false);
      setEditingClass(null);
    } catch (e: any) {
      const message =
        e?.response?.data?.class_name?.[0] ||
        e?.response?.data?.detail ||
        `Could not ${editingClass ? 'update' : 'create'} class. Please try again.`;
      toast.error(message);
    } finally {
      setIsSubmittingForm(false);
    }
  }

  async function handleSelectClass(classItem: ClassSummary) {
    setSelectedClass(classItem);
    const rosterKey = `teacher:roster:${classItem.id}`;
    const cachedRoster = getSwr<ClassEnrollment[]>(rosterKey);
    setRoster(cachedRoster ?? []);
    setIsLoadingRoster(!cachedRoster);
    try {
      const data = await getClassEnrollments(classItem.id);
      setRoster(data);
      setSwr(rosterKey, data);
    } catch {
      if (!cachedRoster) Alert.alert('Error', 'Could not load the class roster.');
    } finally {
      setIsLoadingRoster(false);
    }
  }

  function handleClearSelection() {
    setSelectedClass(null);
    setRoster([]);
  }

  async function handleCopyCode(classItem: ClassSummary) {
    await Clipboard.setStringAsync(classItem.invite_code);
    setCopiedClassId(classItem.id);
    setTimeout(() => setCopiedClassId((prev) => (prev === classItem.id ? null : prev)), 1500);
  }

  function studentDisplayName(e: ClassEnrollment): string {
    const full = [e.student.first_name, e.student.last_name].filter(Boolean).join(' ');
    return full || e.student.username;
  }

  const classOptions = useMemo(
    () =>
      classes.map((c) => ({
        id: c.id,
        label: c.section ? `${c.class_name} (${c.section})` : c.class_name,
      })),
    [classes]
  );

  const visibleClasses = useMemo(
    () =>
      headerClassId !== 'all'
        ? classes.filter((c) => String(c.id) === String(headerClassId))
        : classes,
    [headerClassId, classes]
  );

  return (
    <View style={styles.screen}>
      <TeacherBackground />

      <TeacherHeader
        classes={classOptions}
        selectedClassId={headerClassId}
        onSelectClass={setHeaderClassId}
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scrollContent, { flexGrow: 1 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={BROWN} />}
      >
        <Pressable style={{ flexGrow: 1 }} onPress={handleClearSelection} accessible={false}>
          <View style={styles.titleRow}>
            <View>
              <Text style={styles.pageTitle}>My classes</Text>
              <Text style={styles.pageSub}>
                {classes.length} {classes.length === 1 ? 'class' : 'classes'} managed
              </Text>
            </View>
            <View {...target('classes-new')}>
              <PressableScale style={styles.createButton} scaleTo={0.94} onPress={openCreateModal}>
                <Ionicons name="add" size={18} color={CTA_FG} />
                <Text style={styles.createButtonText}>New class</Text>
              </PressableScale>
            </View>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Text style={styles.sectionLabel}>TAP A CLASS TO SEE ITS STUDENTS</Text>

          {isLoading ? (
            <View style={{ marginTop: 20 }}><BlockLoader /></View>
          ) : visibleClasses.length === 0 ? (
            <Text style={styles.emptyText}>No classes yet — create one above to get started.</Text>
          ) : (
            visibleClasses.map((c, ci) => {
              const isSelected = selectedClass?.id === c.id;
              const justCopied = copiedClassId === c.id;
              return (
                <FadeIn key={c.id} delay={Math.min(ci, 4) * 45}>
                  <View {...(ci === 0 ? target('classes-first') : {})}>
                    <TouchableOpacity
                      style={[styles.classCard, isSelected && styles.classCardSelected]}
                      onPress={() => handleSelectClass(c)}
                      activeOpacity={0.85}
                    >
                      <View style={styles.classCardTopRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.className} numberOfLines={1}>{c.class_name}</Text>
                          {(c.subject || c.section) ? (
                            <Text style={styles.classMeta} numberOfLines={1}>
                              {[c.subject, c.section ? `Section ${c.section}` : ''].filter(Boolean).join(' · ')}
                            </Text>
                          ) : null}
                        </View>
                        <TouchableOpacity
                          onPress={() => openEditModal(c)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="ellipsis-vertical" size={18} color={T('#8A6A2A')} />
                        </TouchableOpacity>
                      </View>

                      <View style={styles.classStatsRow}>
                        <TouchableOpacity
                          style={styles.codeChip}
                          onPress={() => handleCopyCode(c)}
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                        >
                          <Ionicons name="key" size={12} color={justCopied ? GREEN : '#6B4A00'} />
                          <Text style={[styles.classCode, justCopied && { color: GREEN }]}>
                            {justCopied ? 'Copied!' : c.invite_code}
                          </Text>
                          {!justCopied && <Ionicons name="copy-outline" size={12} color="#6B4A00" />}
                        </TouchableOpacity>

                        <View style={styles.classStatPill}>
                          <Ionicons name="people" size={12} color={IS_SCHOOL ? '#FFFFFF' : '#1F4D7A'} />
                          <Text style={styles.classStatText}>
                            {c.student_count} {c.student_count === 1 ? 'student' : 'students'}
                          </Text>
                        </View>

                        <TouchableOpacity
                          style={styles.openBtn}
                          onPress={() => router.push(`/(teacher)/class/${c.id}` as any)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Text style={styles.openBtnText}>Open</Text>
                          <Ionicons name="chevron-forward" size={14} color={CTA_FG} />
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                  </View>
                </FadeIn>
              );
            })
          )}

          {selectedClass && (
            <Pressable onPress={() => {}} accessible={false}>
              <Text style={styles.sectionLabel}>
                STUDENTS — {selectedClass.class_name.toUpperCase()}
              </Text>

              {isLoadingRoster ? (
                <ActivityIndicator size="small" color={ACCENT} style={{ marginTop: 12 }} />
              ) : roster.length === 0 ? (
                <Text style={styles.emptyText}>
                  No students enrolled yet. Share the invite code above.
                </Text>
              ) : (
                <>
                  <View style={styles.sortRow}>
                    <Text style={styles.sortLabel}>Sort</Text>
                    {([['az', 'A–Z'], ['za', 'Z–A']] as const).map(([key, label]) => (
                      <TouchableOpacity
                        key={key}
                        style={[styles.sortChip, rosterSort === key && styles.sortChipActive]}
                        onPress={() => setRosterSort(key)}
                      >
                        <Text style={[styles.sortChipText, rosterSort === key && styles.sortChipTextActive]}>{label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.rosterCard}>
                    {[...roster]
                      .sort((a, b) => {
                        const cmp = studentDisplayName(a).localeCompare(studentDisplayName(b));
                        return rosterSort === 'za' ? -cmp : cmp;
                      })
                      .map((enrollment, idx, arr) => {
                        const name = studentDisplayName(enrollment);
                        const avatarUrl = thumbUrl(enrollment.student.profile_picture, 32);
                        return (
                          <View
                            key={enrollment.id}
                            style={[styles.rosterRow, idx === arr.length - 1 && { borderBottomWidth: 0 }]}
                          >
                            {avatarUrl ? (
                              <CachedImage uri={avatarUrl} size={160} square style={styles.rosterAvatarImage} />
                            ) : (
                              <View style={styles.rosterAvatar}>
                                <Text style={styles.rosterAvatarText}>{name.charAt(0).toUpperCase()}</Text>
                              </View>
                            )}
                            <View style={{ flex: 1 }}>
                              <Text style={styles.rosterName}>{name}</Text>
                              <Text style={styles.rosterSub}>
                                {selectedClass!.class_name}
                                {enrollment.student.section ? ` • ${enrollment.student.section}` : ''}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                  </View>
                </>
              )}
            </Pressable>
          )}
        </Pressable>
      </ScrollView>

      <Modal visible={showFormModal} transparent animationType="fade" onRequestClose={() => setShowFormModal(false)}>
        <KeyboardSafe style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingClass ? 'Edit Class Details' : 'Create A New Class'}
            </Text>

            <Text style={styles.modalLabel}>CLASS NAME</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. Grade 8 TLE8 - A"
              placeholderTextColor="#B8A671"
              value={formClassName}
              onChangeText={setFormClassName}
            />

            <Text style={styles.modalLabel}>SUBJECT</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. TLE"
              placeholderTextColor="#B8A671"
              value={formSubject}
              onChangeText={setFormSubject}
            />

            <Text style={styles.modalLabel}>SECTION</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. A"
              placeholderTextColor="#B8A671"
              value={formSection}
              onChangeText={setFormSection}
            />

            <Text style={styles.modalLabel}>SCHOOL YEAR</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. 2026-2027"
              placeholderTextColor="#B8A671"
              value={formSchoolYear}
              onChangeText={setFormSchoolYear}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => {
                  resetForm();
                  setEditingClass(null);
                  setShowFormModal(false);
                }}
                disabled={isSubmittingForm}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalCreateButton} onPress={handleSubmitForm} disabled={isSubmittingForm}>
                {isSubmittingForm ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.modalCreateText}>{editingClass ? 'Save' : 'Create'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardSafe>
      </Modal>
    </View>
  );
}

export default function ManageClasses() {
  return <ManageClassesScreen />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  scrollContent: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: NAV_CLEARANCE },

  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  pageTitle: { fontSize: 22, fontWeight: '900', color: DARK },
  pageSub: { fontSize: 12, color: T('#8A6A2A'), marginTop: 2, fontWeight: '600' },

  createButton: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: CTA_BG, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', shadowColor: CTA_GLOW, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 8, elevation: 5 },
  createButtonText: { color: CTA_FG, fontSize: 13, fontWeight: '800' },

  errorText: { color: '#B3261E', marginBottom: 12, fontSize: 13 },
  sectionLabel: { fontSize: 11, fontWeight: '800', color: T('#8A6A2A'), letterSpacing: 0.8, marginBottom: 10, marginTop: 6 },
  emptyText: { fontSize: 13, color: T('#8A6A2A'), fontStyle: 'italic', marginBottom: 20 },

  classCard: { backgroundColor: '#fff', borderRadius: 18, borderWidth: 1.5, borderColor: 'rgba(58,43,26,0.06)', padding: 15, marginBottom: 12, gap: 12 },
  classCardSelected: { borderColor: ACCENT },
  classCardTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  className: { fontSize: 16, fontWeight: '900', color: DARK },
  classMeta: { fontSize: 12, color: T('#8A6A2A'), marginTop: 2, fontWeight: '600' },

  codeChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FFF1C7', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  classCode: { fontSize: 12, fontWeight: '800', color: '#6B4A00' },
  openBtn: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: CTA_BG, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  openBtnText: { fontSize: 12, fontWeight: '800', color: CTA_FG },
  classStatsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  classStatPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: IS_SCHOOL ? '#15366B' : '#D6E6F8', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  classStatText: { fontSize: 11, fontWeight: '800', color: IS_SCHOOL ? '#FFFFFF' : '#1F4D7A' },

  rosterCard: { backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: 'rgba(58,43,26,0.06)', marginBottom: 20, overflow: 'hidden' },
  rosterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(58,43,26,0.08)' },
  rosterAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: CTA_BG, alignItems: 'center', justifyContent: 'center' },
  rosterAvatarImage: { width: 32, height: 32, borderRadius: 16 },
  rosterAvatarText: { fontSize: 12, fontWeight: '800', color: CTA_FG },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sortLabel: { fontSize: 12, fontWeight: '700', color: T('#8A6A2A') },
  sortChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.82)', borderWidth: 1, borderColor: T('#EADEC9') },
  sortChipActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  sortChipText: { fontSize: 12, fontWeight: '700', color: DARK },
  sortChipTextActive: { color: '#fff' },
  rosterName: { fontSize: 14, fontWeight: '800', color: DARK },
  rosterSub: { fontSize: 11, color: T('#8A6A2A'), marginTop: 1, fontWeight: '600' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.42)', justifyContent: 'center', padding: 22 },
  modalCard: { backgroundColor: CREAM, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)' },
  modalTitle: { fontSize: 18, fontWeight: '900', color: DARK, marginBottom: 12 },
  modalLabel: { fontSize: 10.5, fontWeight: '800', color: T('#8A6A2A'), letterSpacing: 0.6, marginBottom: 6, marginTop: 10 },
  modalInput: { backgroundColor: '#fff', borderWidth: 1, borderColor: T('#EADEC9'), borderRadius: 12, padding: 11, fontSize: 14, color: DARK, fontWeight: '600' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  modalCancelButton: { flex: 1, paddingVertical: 12, borderRadius: 14, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: T('#EADEC9') },
  modalCancelText: { color: DARK, fontWeight: '800' },
  modalCreateButton: { flex: 1, paddingVertical: 12, borderRadius: 14, alignItems: 'center', backgroundColor: ACCENT },
  modalCreateText: { color: '#fff', fontWeight: '800' },
});