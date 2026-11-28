// mobile/app/(teacher)/quest/[id].tsx
import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet,
  ActivityIndicator, Alert, Modal, Switch, BackHandler,
} from 'react-native';
import { T, HEADER_BG, HEADER_TEXT, activeTheme } from '../../../src/theme/theme';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  getQuestDetail, updateQuest, deleteQuest, createQuestStep, updateQuestStep, deleteQuestStep,
  createChecklistItem, updateChecklistItem, deleteChecklistItem,
} from '../../../src/api/quests';
import { getAssignmentsForQuest, updateAssignmentDates, assignQuest } from '../../../src/api/assignments';
import { getMyClasses, getClassGroups } from '../../../src/api/classrooms';
import { Quest, QuestStep } from '../../../src/types/quests';
import { QuestAssignment } from '../../../src/types/assignments';
import { ClassSummary } from '../../../src/types/classrooms';
import KeyboardSafe from '../../../src/components/KeyboardSafe';
import { useToast } from '../../../src/components/Toast';
import CoverPhotoPicker from '../../../src/components/CoverPhotoPicker';
import { REFERENCE_SETUPS } from '../../../src/constants/referenceSetups';
import { TableSettingDiagram } from '../../../src/components/TableSettingReference';
import DatePickerField from '../../../src/components/DatePickerField';
import { parseISODate, startOfDay, startOfDayISO, endOfDayISO } from '../../../src/utils/dates';
import BlockLoader from '../../../src/components/BlockLoader';

const CREAM = T('#F2E4C4');
const BROWN = T('#3A2B1A');
const GREEN = '#2FA85B';
const ORANGE = T('#EA580C');
const GOLD = T('#F5B921');

interface GroupOption {
  id: number;
  name: string;
  className: string;
}

// A collapsible section: one line when closed (title + short summary), the fields when open.
function Section({ icon, title, summary, open, onToggle, children }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.sectionCard}>
      <TouchableOpacity style={styles.sectionHeader} onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Ionicons name={icon} size={20} color={ORANGE} />
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionName}>{title}</Text>
          {!open ? <Text style={styles.sectionSummary} numberOfLines={1}>{summary}</Text> : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={T('#8A6A2A')} />
      </TouchableOpacity>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

export default function QuestDetailScreen() {
  const router = useRouter();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const questId = Number(id);

  const [quest, setQuest] = useState<Quest | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [titleDraft, setTitleDraft] = useState('');
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [coverDraft, setCoverDraft] = useState('');
  const [isSavingHeader, setIsSavingHeader] = useState(false);
  // Edits stay as a draft until the teacher taps Save Changes (or are dropped with Cancel)
  const [publishDraft, setPublishDraft] = useState(false);
  const [referenceDraft, setReferenceDraft] = useState<string[]>([]); // sample table settings students see
  const toggleReference = (key: string) =>
    setReferenceDraft((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const [isSavingAll, setIsSavingAll] = useState(false);

  // ---- Classes multi-select ----
  const [myClasses, setMyClasses] = useState<ClassSummary[]>([]);
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>([]);
  const [classPickerVisible, setClassPickerVisible] = useState(false);
  const [isSavingClasses, setIsSavingClasses] = useState(false);

  // ---- Due dates (one per group assignment) ----
  const [assignments, setAssignments] = useState<QuestAssignment[]>([]);
  // Start / due date being edited for each group's assignment
  const [editingDates, setEditingDates] = useState<Record<number, { start: Date | null; due: Date | null }>>({});
  const [savingAssignmentId, setSavingAssignmentId] = useState<number | null>(null);
  const [savedAssignmentId, setSavedAssignmentId] = useState<number | null>(null);

  // ---- Assign to chosen groups ----
  const [groupOptions, setGroupOptions] = useState<GroupOption[]>([]);
  const [pickedGroupIds, setPickedGroupIds] = useState<number[]>([]);
  const [groupPickerVisible, setGroupPickerVisible] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);

  // ---- Step modal (add or edit) ----
  const [stepModalVisible, setStepModalVisible] = useState(false);
  const [editingStep, setEditingStep] = useState<QuestStep | null>(null);
  const [modalTitle, setModalTitle] = useState('');
  const [modalInstruction, setModalInstruction] = useState('');
  const [modalChecklist, setModalChecklist] = useState<{ id?: number; text: string }[]>([]);
  const [modalChecklistInput, setModalChecklistInput] = useState('');
  const [modalPoints, setModalPoints] = useState('');
  const [modalBadgeOn, setModalBadgeOn] = useState(false);
  const [modalBadgeName, setModalBadgeName] = useState('');
  const [isSavingStep, setIsSavingStep] = useState(false);

  // Which section is open (one at a time keeps the screen short)
  const [openSection, setOpenSection] = useState<'details' | 'classes' | 'dates' | 'references' | null>(null);
  const toggleSection = (k: 'details' | 'classes' | 'dates' | 'references') => setOpenSection((cur) => (cur === k ? null : k));

  function extractErrorMessage(e: any, fallback: string): string {
    const data = e?.response?.data;
    if (!data) return fallback;
    if (data.detail) return data.detail;
    const firstKey = Object.keys(data)[0];
    if (firstKey && Array.isArray(data[firstKey])) return data[firstKey][0];
    return fallback;
  }

  async function loadQuest() {
    setError('');
    try {
      const data = await getQuestDetail(questId);
      setQuest(data);
      setTitleDraft(data.title);
      setDescriptionDraft(data.description);
      setCoverDraft(data.cover_image_url || '');
      setSelectedClassIds(data.classes);
      setPublishDraft(data.is_published);
      setReferenceDraft(data.reference_setups ?? []);
    } catch (e: any) {
      setError(extractErrorMessage(e, 'Could not load this quest.'));
    }
  }

  async function loadAssignments() {
    try {
      const data = await getAssignmentsForQuest(questId);
      setAssignments(data);
      const dates: Record<number, { start: Date | null; due: Date | null }> = {};
      data.forEach((a) => { dates[a.id] = { start: parseISODate(a.start_date), due: parseISODate(a.due_date) }; });
      setEditingDates(dates);
    } catch {
      // due dates are supplementary info, fail quietly
    }
  }

  useFocusEffect(
    useCallback(() => {
      setIsLoading(true);
      Promise.all([loadQuest(), loadAssignments()]).finally(() => setIsLoading(false));
    }, [questId])
  );

  useEffect(() => {
    getMyClasses().then(setMyClasses).catch(() => {});
  }, []);

  // Groups that belong to this quest's classes, for the group picker
  const questClassKey = quest?.classes?.join(',') ?? '';
  useEffect(() => {
    if (!quest || myClasses.length === 0) return;
    Promise.all(
      quest.classes.map(async (cid) => {
        const cls = myClasses.find((c) => c.id === cid);
        try {
          const groups = await getClassGroups(cid);
          return groups.map((g) => ({
            id: g.id,
            name: g.group_name || `Group ${g.group_number}`,
            className: cls?.class_name || `#${cid}`,
          }));
        } catch {
          return [] as GroupOption[];
        }
      })
    ).then((lists) => setGroupOptions(lists.flat()));
  }, [questClassKey, myClasses.length]);

  function toggleClassSelection(classId: number) {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((cid) => cid !== classId) : [...prev, classId]
    );
  }

  function toggleGroupPick(groupId: number) {
    setPickedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((g) => g !== groupId) : [...prev, groupId]
    );
  }

  // The class picker only changes the draft; it is saved with Save Changes
  function handleSaveClasses() {
    if (selectedClassIds.length === 0) {
      Alert.alert('No classes selected', 'A quest must belong to at least one class.');
      return;
    }
    setClassPickerVisible(false);
  }

  // shows "Saved" on the Save Changes button for 2.5 s so the teacher can see it worked
  const [headerSaved, setHeaderSaved] = useState(false);

  const sameDay = (x: Date | null, y: Date | null) =>
    (!x && !y) || (!!x && !!y && startOfDay(x).getTime() === startOfDay(y).getTime());

  // ---- What has the teacher changed but not saved yet? ----
  const changedAssignments = assignments.filter((a) => {
    const e = editingDates[a.id];
    return !!e && (!sameDay(e.start, parseISODate(a.start_date)) || !sameDay(e.due, parseISODate(a.due_date)));
  });
  const classesChanged = !!quest && [...selectedClassIds].sort().join(',') !== [...quest.classes].sort().join(',');
  const detailsChanged = !!quest && (
    titleDraft.trim() !== quest.title ||
    descriptionDraft.trim() !== quest.description ||
    coverDraft !== (quest.cover_image_url || '')
  );
  const publishChanged = !!quest && publishDraft !== quest.is_published;
  const referencesChanged = !!quest && [...referenceDraft].sort().join(',') !== [...(quest.reference_setups ?? [])].sort().join(',');
  const dirty = detailsChanged || classesChanged || publishChanged || referencesChanged || changedAssignments.length > 0;

  function handleCancel() {
    if (!dirty) {
      router.back();
      return;
    }
    Alert.alert('Discard changes?', 'Your unsaved changes to this quest will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  }

  // Phone back button asks first when there is something unsaved
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!dirty) return false;
      handleCancel();
      return true;
    });
    return () => sub.remove();
  }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSaveAll() {
    if (!quest || !dirty) return;
    if (!titleDraft.trim()) {
      Alert.alert('Missing title', 'Quest title cannot be empty.');
      return;
    }
    if (selectedClassIds.length === 0) {
      Alert.alert('No classes selected', 'A quest must belong to at least one class.');
      return;
    }
    for (const a of changedAssignments) {
      const { start, due } = editingDates[a.id];
      if (start && due && startOfDay(due) < startOfDay(start)) {
        Alert.alert('Check the dates', `${a.group_name || 'A group'}: the due date cannot be before the start date.`);
        return;
      }
    }

    setIsSavingAll(true);
    try {
      if (detailsChanged || classesChanged || publishChanged || referencesChanged) {
        await updateQuest(questId, {
          ...(detailsChanged ? { title: titleDraft.trim(), description: descriptionDraft.trim(), cover_image_url: coverDraft } : {}),
          ...(classesChanged ? { classes: selectedClassIds } : {}),
          ...(publishChanged ? { is_published: publishDraft } : {}),
          ...(referencesChanged ? { reference_setups: referenceDraft } : {}),
        });
      }
      for (const a of changedAssignments) {
        const { start, due } = editingDates[a.id];
        await updateAssignmentDates(a.id, { start_date: startOfDayISO(start), due_date: endOfDayISO(due) });
      }
      await Promise.all([loadQuest(), loadAssignments()]);
      toast.success('Changes saved');
    } catch (e: any) {
      toast.error(extractErrorMessage(e, 'Could not save the changes. Nothing was lost, so you can try again.'));
    } finally {
      setIsSavingAll(false);
    }
  }

  // Safe to run again: the backend uses get_or_create, so already-assigned groups are skipped
  async function handleAssignToGroups() {
    if (!quest) return;
    if (!quest.is_published) {
      Alert.alert('Not published', 'Publish the quest first, then assign it to groups.');
      return;
    }
    if (pickedGroupIds.length === 0) {
      Alert.alert('No groups selected', 'Choose at least one group to assign this quest to.');
      return;
    }
    setIsAssigning(true);
    try {
      const before = assignments.length;
      const result = await assignQuest({
        quest: quest.id,
        quest_mode: 'group',
        due_date: null,
        group_ids: pickedGroupIds,
      });
      await loadAssignments();
      const added = Math.max(0, assignments.length === before ? result.filter((r) => !assignments.some((a) => a.id === r.id)).length : 0);
      setPickedGroupIds([]);
      toast.success(added > 0 ? `Assigned to ${added} new group(s)` : 'The selected groups now have this quest');
    } catch (e: any) {
      toast.error(extractErrorMessage(e, 'Could not assign. Make sure the groups have members.'));
    } finally {
      setIsAssigning(false);
    }
  }

  async function handleDeleteQuest() {
    if (!quest) return;
    Alert.alert(
      'Delete Quest',
      `Delete "${quest.title}"? This permanently removes the quest, all its steps, and checklist items.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteQuest(quest.id);
              toast.success('Quest deleted');
              router.back();
            } catch (e: any) {
              toast.error(extractErrorMessage(e, 'Could not delete this quest.'));
            }
          },
        },
      ]
    );
  }

  function openAddStep() {
    setEditingStep(null);
    setModalTitle('');
    setModalInstruction('');
    setModalChecklist([]);
    setModalChecklistInput('');
    setModalPoints('');
    setModalBadgeOn(false);
    setModalBadgeName('');
    setStepModalVisible(true);
  }

  function openEditStep(step: QuestStep) {
    setEditingStep(step);
    setModalTitle(step.title);
    setModalInstruction(step.instruction);
    setModalChecklist(step.checklist_items.map((c) => ({ id: c.id, text: c.checklist_text })));
    setModalChecklistInput('');
    setModalPoints(step.points > 0 ? String(step.points) : '');
    setModalBadgeOn(!!step.badge_name);
    setModalBadgeName(step.badge_name || '');
    setStepModalVisible(true);
  }

  function addModalChecklistItem() {
    if (!modalChecklistInput.trim()) return;
    setModalChecklist((prev) => [...prev, { text: modalChecklistInput.trim() }]);
    setModalChecklistInput('');
  }

  function removeModalChecklistItem(index: number) {
    setModalChecklist((prev) => prev.filter((_, i) => i !== index));
  }

  async function confirmStepModal() {
    if (!modalTitle.trim() || !modalInstruction.trim()) {
      Alert.alert('Missing info', 'Please enter a step title and description.');
      return;
    }
    if (modalChecklist.length === 0) {
      Alert.alert('Missing checklist', 'Add at least one checklist item.');
      return;
    }
    const pointsNumber = modalPoints.trim() === '' ? 0 : Number(modalPoints);
    if (!Number.isInteger(pointsNumber) || pointsNumber < 0 || pointsNumber > 1000) {
      Alert.alert('Invalid points', 'Points must be a whole number from 0 to 1000.');
      return;
    }
    if (modalBadgeOn && !modalBadgeName.trim()) {
      Alert.alert('Badge name needed', 'Enter a name for the badge, or turn the badge off.');
      return;
    }
    if (!quest) return;
    const rewardFields = { points: pointsNumber, badge_name: modalBadgeOn ? modalBadgeName.trim() : '' };

    setIsSavingStep(true);
    try {
      if (editingStep) {
        await updateQuestStep(editingStep.id, {
          title: modalTitle.trim(),
          instruction: modalInstruction.trim(),
          ...rewardFields,
        });
        for (let i = 0; i < modalChecklist.length; i++) {
          const item = modalChecklist[i];
          if (item.id) {
            await updateChecklistItem(item.id, { checklist_text: item.text, order_index: i + 1 });
          } else {
            await createChecklistItem(editingStep.id, { checklist_text: item.text, order_index: i + 1 });
          }
        }
        const keptIds = new Set(modalChecklist.filter((c) => c.id).map((c) => c.id));
        for (const original of editingStep.checklist_items) {
          if (!keptIds.has(original.id)) {
            await deleteChecklistItem(original.id);
          }
        }
      } else {
        const nextOrder = Math.max(0, ...(quest.steps || []).map((s) => s.step_order)) + 1;
        const createdStep = await createQuestStep(quest.id, {
          step_order: nextOrder,
          title: modalTitle.trim(),
          instruction: modalInstruction.trim(),
          is_final_step: false, // the server marks the last step as final
          is_required: true,
          ...rewardFields,
        });
        for (let i = 0; i < modalChecklist.length; i++) {
          await createChecklistItem(createdStep.id, {
            checklist_text: modalChecklist[i].text,
            order_index: i + 1,
          });
        }
      }

      setStepModalVisible(false);
      await loadQuest();
      toast.success(editingStep ? 'Step updated' : 'Step added');
    } catch (e: any) {
      toast.error(extractErrorMessage(e, 'Could not save this step.'));
    } finally {
      setIsSavingStep(false);
    }
  }

  function handleDeleteStep(step: QuestStep) {
    Alert.alert('Delete Step', `Delete "${step.title}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await deleteQuestStep(step.id);
            await loadQuest();
            toast.success('Step deleted');
          } catch (e: any) {
            toast.error(extractErrorMessage(e, 'Could not delete this step.'));
          }
        },
      },
    ]);
  }

  if (isLoading || !quest) {
    return (
      <View style={styles.centered}>
        <BlockLoader />
      </View>
    );
  }

  const pickedNames = groupOptions.filter((g) => pickedGroupIds.includes(g.id)).map((g) => g.name).join(', ');

  const classNames = selectedClassIds.map((cid) => myClasses.find((c) => c.id === cid)?.class_name || `#${cid}`).join(', ');

  return (
    <View style={{ flex: 1, backgroundColor: CREAM }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={handleCancel} style={styles.backRow}>
          <Ionicons name="arrow-back" size={20} color={BROWN} />
          <Text style={styles.headerTitle}>Edit Quest</Text>
        </TouchableOpacity>
      </View>

      <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {/* ---- Summary: what quest is this, is it live? ---- */}
        <View style={styles.summaryCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.summaryTitle} numberOfLines={2}>{quest.title}</Text>
            <Text style={[styles.statusBadge, publishDraft ? styles.statusPublished : styles.statusDraft]}>
              {publishDraft ? 'Published' : 'Draft'}
            </Text>
          </View>
          <View style={{ alignItems: 'center' }}>
            <Switch value={publishDraft} onValueChange={setPublishDraft} trackColor={{ false: T('#EADEC9'), true: GREEN }} />
            <Text style={styles.summaryHint}>{publishDraft ? 'Visible' : 'Hidden'}</Text>
          </View>
        </View>

        {/* ---- Details ---- */}
        <Section icon="create-outline" title="Details" summary="Title, description, cover photo" open={openSection === 'details'} onToggle={() => toggleSection('details')}>
          <Text style={styles.label}>Quest Title</Text>
          <TextInput style={styles.input} value={titleDraft} onChangeText={setTitleDraft} />

          <Text style={styles.label}>Description</Text>
          <TextInput style={[styles.input, styles.multiline]} value={descriptionDraft} onChangeText={setDescriptionDraft} multiline />

          <Text style={styles.label}>Cover Photo</Text>
          <CoverPhotoPicker value={coverDraft} onChange={setCoverDraft} />
        </Section>

        {/* ---- Classes and groups ---- */}
        <Section
          icon="people-outline"
          title="Classes & groups"
          summary={`${classNames || 'No classes'} · ${assignments.length} group${assignments.length === 1 ? '' : 's'} assigned`}
          open={openSection === 'classes'}
          onToggle={() => toggleSection('classes')}
        >
          <Text style={styles.label}>Classes</Text>
          <TouchableOpacity
            style={styles.classSummaryBox}
            onPress={() => setClassPickerVisible(true)}
          >
            <Text style={styles.classSummaryText} numberOfLines={2}>
              {myClasses.length > 0 ? classNames || 'No classes assigned' : 'Loading...'}
            </Text>
            <Ionicons name="create-outline" size={16} color={T('#8A6A2A')} />
          </TouchableOpacity>

          <Text style={styles.label}>Add groups</Text>
          <TouchableOpacity style={styles.classSummaryBox} onPress={() => setGroupPickerVisible(true)}>
            <Text style={styles.classSummaryText} numberOfLines={2}>
              {pickedGroupIds.length === 0 ? 'Choose groups...' : pickedNames}
            </Text>
            <Ionicons name="chevron-down" size={16} color={T('#8A6A2A')} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.assignButton, pickedGroupIds.length === 0 && { opacity: 0.5 }]}
            onPress={handleAssignToGroups}
            disabled={isAssigning || pickedGroupIds.length === 0}
          >
            {isAssigning
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text style={styles.assignButtonText}>Assign to selected groups</Text>}
          </TouchableOpacity>
        </Section>

        {/* ---- Start and due dates (one per group) ---- */}
        <Section
          icon="calendar-outline"
          title="Start & due dates"
          summary={assignments.length === 0 ? 'Not assigned to any group yet' : `${assignments.length} group${assignments.length === 1 ? '' : 's'}`}
          open={openSection === 'dates'}
          onToggle={() => toggleSection('dates')}
        >
          {assignments.length === 0 ? (
            <Text style={styles.emptyText}>Not yet assigned to any group.</Text>
          ) : (
            assignments.map((a) => (
              <View key={a.id} style={styles.dueDateCard}>
                <View style={styles.dueDateHeaderRow}>
                  <Text style={styles.dueDateGroupName}>{a.group_name || `Group #${a.group}`}</Text>
                </View>
                <Text style={styles.dateFieldLabel}>Start date</Text>
                <DatePickerField
                  value={editingDates[a.id]?.start ?? null}
                  onChange={(d) =>
                    setEditingDates((prev) => {
                      const cur = prev[a.id] ?? { start: null, due: null };
                      const due = d && cur.due && startOfDay(cur.due) < startOfDay(d) ? null : cur.due;
                      return { ...prev, [a.id]: { start: d, due } };
                    })
                  }
                  placeholder="Right away"
                />
                <Text style={[styles.dateFieldLabel, { marginTop: 8 }]}>Due date</Text>
                <DatePickerField
                  value={editingDates[a.id]?.due ?? null}
                  onChange={(d) => setEditingDates((prev) => ({ ...prev, [a.id]: { start: prev[a.id]?.start ?? null, due: d } }))}
                  minDate={editingDates[a.id]?.start ?? null}
                  placeholder="No due date"
                />
              </View>
            ))
          )}
        </Section>

        {/* ---- Sample table settings students can look at ---- */}
        <Section
          icon="restaurant-outline"
          title="Sample table settings"
          summary={referenceDraft.length === 0 ? 'None shown to students' : `${referenceDraft.length} selected`}
          open={openSection === 'references'}
          onToggle={() => toggleSection('references')}
        >
          <Text style={styles.refHint}>
            Choose the setups students may look at when they start the quest and before they submit. Choose none for an assessment.
          </Text>
          {REFERENCE_SETUPS.map((r) => {
            const on = referenceDraft.includes(r.key);
            return (
              <TouchableOpacity key={r.key} style={[styles.refCard, on && styles.refCardOn]} onPress={() => toggleReference(r.key)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <View style={styles.refThumb}><TableSettingDiagram setup={r.key} small /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.refName}>{r.label}</Text>
                  <Text style={styles.refDesc}>{r.description}</Text>
                </View>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? GREEN : '#B8A671'} />
              </TouchableOpacity>
            );
          })}
        </Section>

        {/* ---- Steps (always visible: the main content of a quest) ---- */}
        <View style={styles.stepsHeader}>
          <Text style={styles.sectionTitle}>Steps ({quest.steps?.length || 0})</Text>
          <TouchableOpacity onPress={openAddStep} style={styles.addStepLink} accessibilityRole="button">
            <Ionicons name="add" size={16} color={ORANGE} />
            <Text style={styles.addStepLinkText}>Add step</Text>
          </TouchableOpacity>
        </View>
        {(quest.steps || []).map((step, i) => (
          <View key={step.id} style={styles.stepCard}>
            <View style={styles.stepNumberCircle}>
              <Text style={styles.stepNumberText}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepCardTitle}>{step.title}</Text>
              <Text style={styles.stepCardMeta}>{step.checklist_items.length} checklist items</Text>
              <View style={styles.rewardChipRow}>
                {step.is_final_step && (
                  <View style={[styles.rewardChip, styles.finalChip]}><Text style={styles.finalChipText}>Final step</Text></View>
                )}
                {step.points > 0 && (
                  <View style={[styles.rewardChip, styles.pointsChip]}><Text style={styles.pointsChipText}>+{step.points} pts</Text></View>
                )}
                {!!step.badge_name && (
                  <View style={[styles.rewardChip, styles.badgeChip]}>
                    <Ionicons name="ribbon" size={11} color={T('#7C2D12')} />
                    <Text style={styles.badgeChipText} numberOfLines={1}>{step.badge_name}</Text>
                  </View>
                )}
              </View>
            </View>
            <TouchableOpacity onPress={() => openEditStep(step)} style={{ padding: 4 }}>
              <Ionicons name="create-outline" size={20} color={BROWN} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleDeleteStep(step)} style={{ padding: 4 }}>
              <Ionicons name="trash-outline" size={18} color="#B3261E" />
            </TouchableOpacity>
          </View>
        ))}

        {/* ---- Delete: kept away from the everyday actions ---- */}
        <TouchableOpacity style={styles.deleteQuestButton} onPress={handleDeleteQuest}>
          <Ionicons name="trash-outline" size={16} color="#B3261E" />
          <Text style={styles.deleteQuestButtonText}>Delete this quest</Text>
        </TouchableOpacity>
      </ScrollView>
      </KeyboardSafe>

      {/* ---- Cancel / Save Changes ---- */}
      <View style={styles.bottomBar}>
        <TouchableOpacity style={styles.cancelBtn} onPress={handleCancel} disabled={isSavingAll}>
          <Text style={styles.cancelBtnText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.saveBtn, (!dirty || isSavingAll) && { opacity: 0.5 }]}
          onPress={handleSaveAll}
          disabled={!dirty || isSavingAll}
        >
          {isSavingAll ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Save Changes</Text>}
        </TouchableOpacity>
      </View>

      {/* ---- Group picker modal ---- */}
      <Modal visible={groupPickerVisible} transparent animationType="slide" onRequestClose={() => setGroupPickerVisible(false)}>
        <KeyboardSafe style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Select Groups</Text>
              <TouchableOpacity onPress={() => setGroupPickerVisible(false)}>
                <Ionicons name="checkmark" size={26} color={ORANGE} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>Groups that already have this quest are skipped.</Text>
            <ScrollView>
              {groupOptions.length === 0 ? (
                <Text style={styles.emptyText}>No groups in this quest's classes yet.</Text>
              ) : (
                groupOptions.map((g) => {
                  const picked = pickedGroupIds.includes(g.id);
                  const already = assignments.some((a) => a.group === g.id);
                  return (
                    <TouchableOpacity key={g.id} style={styles.classRow} onPress={() => toggleGroupPick(g.id)}>
                      <Ionicons
                        name={picked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={picked ? GREEN : '#B8A671'}
                      />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={styles.classRowName}>{g.name}</Text>
                        <Text style={styles.classRowMeta}>
                          {g.className}{already ? ' • already assigned' : ''}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>
        </KeyboardSafe>
      </Modal>

      {/* ---- Classes picker modal ---- */}
      <Modal visible={classPickerVisible} transparent animationType="slide" onRequestClose={() => setClassPickerVisible(false)}>
        <KeyboardSafe style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Assigned Classes</Text>
              <TouchableOpacity onPress={handleSaveClasses} disabled={isSavingClasses}>
                {isSavingClasses ? <ActivityIndicator color={ORANGE} /> : <Ionicons name="checkmark" size={26} color={ORANGE} />}
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSubtitle}>Tap to select one or more classes. Tap Save Changes on the quest page to keep them.</Text>
            <ScrollView>
              {myClasses.map((c) => {
                const isSelected = selectedClassIds.includes(c.id);
                return (
                  <TouchableOpacity key={c.id} style={styles.classRow} onPress={() => toggleClassSelection(c.id)}>
                    <Ionicons
                      name={isSelected ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={isSelected ? GREEN : '#B8A671'}
                    />
                    <View style={{ marginLeft: 10, flex: 1 }}>
                      <Text style={styles.classRowName}>{c.class_name}</Text>
                      <Text style={styles.classRowMeta}>{c.student_count} students</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </KeyboardSafe>
      </Modal>

      {/* ---- Step edit/add modal ---- */}
      <Modal visible={stepModalVisible} transparent animationType="slide" onRequestClose={() => setStepModalVisible(false)}>
        <KeyboardSafe style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>{editingStep ? 'Edit Step' : 'New Step'}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                <TouchableOpacity onPress={() => setStepModalVisible(false)} disabled={isSavingStep} accessibilityLabel="Cancel">
                  <Ionicons name="close" size={26} color={BROWN} />
                </TouchableOpacity>
                <TouchableOpacity onPress={confirmStepModal} disabled={isSavingStep} accessibilityLabel="Save step">
                  {isSavingStep ? <ActivityIndicator color={ORANGE} /> : <Ionicons name="checkmark" size={26} color={ORANGE} />}
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView>
              <Text style={styles.label}>Step Title:</Text>
              <TextInput style={styles.input} value={modalTitle} onChangeText={setModalTitle} />

              <Text style={styles.label}>Step Description:</Text>
              <TextInput style={[styles.input, styles.multiline]} value={modalInstruction} onChangeText={setModalInstruction} multiline />

              <Text style={styles.label}>Step Checklist:</Text>
              {modalChecklist.map((item, i) => (
                <View key={i} style={styles.checklistRow}>
                  <Ionicons name="checkbox" size={18} color={GREEN} />
                  <Text style={styles.checklistText}>{item.text}</Text>
                  <TouchableOpacity onPress={() => removeModalChecklistItem(i)}>
                    <Ionicons name="close-circle-outline" size={18} color="#B8A671" />
                  </TouchableOpacity>
                </View>
              ))}
              <View style={styles.checklistInputRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={modalChecklistInput}
                  onChangeText={setModalChecklistInput}
                  placeholder="Add a checklist item"
                  onSubmitEditing={addModalChecklistItem}
                />
                <TouchableOpacity style={styles.addChecklistButton} onPress={addModalChecklistItem}>
                  <Ionicons name="add" size={20} color="#fff" />
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Rewards (optional):</Text>
              <Text style={styles.rewardHint}>
                Step points are given when the checklist is complete. The last step's points and any badge are given to every group member after you send feedback on the final submission. Students who already earned a reward keep it.
              </Text>
              <View style={styles.rewardsBox}>
                <Text style={styles.rewardLabel}>Points for completing this step</Text>
                <TextInput
                  style={styles.input}
                  value={modalPoints}
                  onChangeText={setModalPoints}
                  placeholder="0"
                  keyboardType="number-pad"
                />
                <View style={styles.badgeToggleRow}>
                  <Text style={styles.rewardLabel}>Award a badge</Text>
                  <Switch value={modalBadgeOn} onValueChange={setModalBadgeOn} trackColor={{ false: T('#EADEC9'), true: GREEN }} />
                </View>
                {modalBadgeOn && (
                  <TextInput
                    style={styles.input}
                    value={modalBadgeName}
                    onChangeText={setModalBadgeName}
                    placeholder="Badge name, e.g. Table Setting Pro"
                  />
                )}
              </View>
            </ScrollView>
          </View>
        </KeyboardSafe>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: CREAM },
  header: { backgroundColor: HEADER_BG, paddingTop: 50, paddingBottom: 16, paddingHorizontal: 20, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 18, fontWeight: '800', color: BROWN },

  content: { padding: 20, paddingBottom: 60 },
  error: { color: '#B3261E', marginBottom: 12 },
  emptyText: { fontSize: 12, color: T('#8A6A2A'), fontStyle: 'italic', marginBottom: 4 },

  refHint: { fontSize: 11, color: T('#8A6A2A'), lineHeight: 16, marginTop: 10, marginBottom: 10 },
  refCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderColor: T('#EADEC9'), padding: 10, marginBottom: 10 },
  refCardOn: { borderColor: GREEN, backgroundColor: '#F0FDF4' },
  refThumb: { width: 110, height: 96, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  refName: { fontSize: 13, fontWeight: '800', color: BROWN },
  refDesc: { fontSize: 11, color: T('#8A6A2A'), marginTop: 3, lineHeight: 16 },
  bottomBar: { flexDirection: 'row', gap: 10, padding: 16, paddingBottom: 24, backgroundColor: CREAM, borderTopWidth: 1, borderTopColor: 'rgba(58,43,26,0.1)' },
  cancelBtn: { flex: 1, borderWidth: 1.5, borderColor: BROWN, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  cancelBtnText: { color: BROWN, fontWeight: '800', fontSize: 15 },
  saveBtn: { flex: 2, backgroundColor: ORANGE, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  summaryCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1.5, borderColor: ORANGE, padding: 16, marginBottom: 12 },
  summaryTitle: { fontSize: 17, fontWeight: '900', color: BROWN, marginBottom: 6 },
  summaryHint: { fontSize: 10, color: T('#8A6A2A'), fontWeight: '700' },
  sectionCard: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: T('#EADEC9'), marginBottom: 10, overflow: 'hidden' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  sectionName: { fontSize: 14, fontWeight: '800', color: BROWN },
  sectionSummary: { fontSize: 11, color: T('#8A6A2A'), marginTop: 2 },
  sectionBody: { paddingHorizontal: 14, paddingBottom: 14, borderTopWidth: 1, borderTopColor: 'rgba(58,43,26,0.08)' },
  stepsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: 10 },
  addStepLink: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1.5, borderColor: ORANGE },
  addStepLinkText: { color: ORANGE, fontWeight: '800', fontSize: 12 },
  detailsCard: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1.5, borderColor: ORANGE, padding: 16, marginBottom: 20 },
  publishRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  statusBadge: { fontSize: 11, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  statusPublished: { backgroundColor: '#DCFCE7', color: '#166534' },
  statusDraft: { backgroundColor: '#F3F4F6', color: BROWN },

  label: { fontSize: 11, fontWeight: '700', color: T('#8A6A2A'), letterSpacing: 0.3, marginBottom: 6, marginTop: 10 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: T('#EADEC9'), borderRadius: 10, padding: 10, fontSize: 14, color: BROWN },
  multiline: { minHeight: 70, textAlignVertical: 'top' },

  classSummaryBox: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#fff', borderWidth: 1, borderColor: T('#EADEC9'), borderRadius: 10, padding: 12,
  },
  classSummaryText: { flex: 1, fontSize: 13, color: BROWN, fontWeight: '600' },

  dueDateCard: { backgroundColor: '#FBF6EA', borderWidth: 1, borderColor: T('#EADEC9'), borderRadius: 10, padding: 10, marginBottom: 6 },
  dueDateHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  dueDateGroupName: { fontSize: 12, fontWeight: '700', color: BROWN },
  savedText: { fontSize: 11, fontWeight: '700', color: GREEN },
  dateFieldLabel: { fontSize: 11, fontWeight: '700', color: T('#8A6A2A'), marginBottom: 4 },
  dateSaveButton: { backgroundColor: GREEN, borderRadius: 10, paddingVertical: 10, alignItems: 'center', marginTop: 10 },
  dateSaveButtonText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  dueDateSaveButton: { backgroundColor: GREEN, borderRadius: 10, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },

  assignButton: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 11, alignItems: 'center', marginTop: 8, marginBottom: 4 },
  assignButtonText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  saveHeaderButton: { backgroundColor: T('#5C3A2E'), borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 16 },
  saveHeaderButtonText: { color: '#fff', fontWeight: '700' },

  deleteQuestButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: '#B3261E', borderRadius: 12, paddingVertical: 12, marginTop: 10,
  },
  deleteQuestButtonText: { color: '#B3261E', fontWeight: '700' },

  sectionTitle: { fontSize: 15, fontWeight: '800', color: BROWN },
  stepCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 8, gap: 10 },
  stepNumberCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { color: '#fff', fontWeight: '800' },
  stepCardTitle: { fontSize: 13, fontWeight: '700', color: ORANGE },
  stepCardMeta: { fontSize: 11, color: T('#8A6A2A'), marginTop: 2 },
  rewardChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  rewardChip: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  finalChip: { backgroundColor: '#E5E7EB' },
  finalChipText: { fontSize: 10, fontWeight: '800', color: '#374151' },
  pointsChip: { backgroundColor: '#DCFCE7' },
  pointsChipText: { fontSize: 10, fontWeight: '800', color: '#166534' },
  badgeChip: { backgroundColor: '#FDE68A', maxWidth: 160 },
  badgeChipText: { fontSize: 10, fontWeight: '800', color: T('#7C2D12'), flexShrink: 1 },
  rewardHint: { fontSize: 11, color: T('#8A6A2A'), lineHeight: 16, marginBottom: 8 },
  rewardsBox: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: T('#EADEC9'), padding: 12, gap: 8, marginBottom: 20 },
  rewardLabel: { fontSize: 12, fontWeight: '700', color: BROWN },
  badgeToggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },

  addStepButton: { borderWidth: 1.5, borderColor: '#B8A671', borderStyle: 'dashed', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  addStepButtonText: { color: T('#8A6A2A'), fontWeight: '700' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: CREAM, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '85%' },
  modalHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  modalTitle: { fontSize: 17, fontWeight: '800', color: BROWN },
  modalSubtitle: { fontSize: 12, color: T('#8A6A2A'), marginBottom: 10 },

  classRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(58,43,26,0.08)' },
  classRowName: { fontSize: 14, fontWeight: '700', color: BROWN },
  classRowMeta: { fontSize: 11, color: T('#8A6A2A') },

  checklistRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  checklistText: { flex: 1, fontSize: 13, color: BROWN },
  checklistInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 6 },
  addChecklistButton: { backgroundColor: ORANGE, borderRadius: 10, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});