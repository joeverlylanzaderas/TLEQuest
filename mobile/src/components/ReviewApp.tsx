// mobile/src/components/ReviewApp.tsx
// "Review the app": the questionnaire from the Google Form (rating, usability scale, functionality scale,
// feature checklist, comments) plus a few extra questions. It is a step by step screen.
// The wording comes from the server (GET /feedback/questions/), so it is the same for everyone and can be changed in one place.
//   <ReviewApp role="student" />      used by app/(student)/review.tsx and app/(teacher)/review.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, Platform, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, HEADER_BG, HEADER_TEXT } from '../theme/theme';
import { getMyReview, getReviewQuestions, sendMyReview } from '../api/feedback';
import { ReviewAnswers, ReviewQuestionnaire } from '../types/feedback';
import KeyboardSafe from './KeyboardSafe';
import BlockLoader from './BlockLoader';

const PAGE = T('#F5EDD8');
const BROWN = T('#5C2C16');
const MUTED = T('#8A6A2A');
const ORANGE = T('#EA580C');
const GOLD = T('#F5B921');
const LINE = T('#EADEC9');
const GREEN = '#22C55E';
const DARK_GREEN = '#166534';

function deviceGuess() {
  // On Android, React Native knows the phone's brand, model and Android version, so we can fill them in for the user.
  const c: any = (Platform as any).constants ?? {};
  const model = Platform.OS === 'android' ? [c.Brand, c.Model].filter(Boolean).join(' ') : String(c.systemName ?? Platform.OS);
  const version = Platform.OS === 'android' ? String(c.Release ?? '') : String(Platform.Version ?? '');
  return { model: model.trim(), version: version.trim() };
}

function emptyAnswers(q: ReviewQuestionnaire): ReviewAnswers {
  const d = deviceGuess();
  return {
    grade_section: '', phone_model: d.model, android_version: d.version,
    app_version: String(Constants.expoConfig?.version ?? ''),
    overall_rating: 0,
    sus_answers: q.sus.map(() => 0),
    functionality_answers: q.functionality.map(() => 0),
    feature_checklist: {}, extra_answers: {}, recommend_score: null, would_use_again: '',
    liked: '', confusing: '', broken: '', change: '',
  };
}

// Keeps the answers while the app is open, so leaving and coming back does not lose them.
let draft: ReviewAnswers | null = null;

export default function ReviewApp({ role }: { role: 'student' | 'teacher' }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ScrollView>(null);
  const [q, setQ] = useState<ReviewQuestionnaire | null>(null);
  const [a, setA] = useState<ReviewAnswers | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [sentBefore, setSentBefore] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [questions, mine] = await Promise.all([getReviewQuestions(), getMyReview().catch(() => null)]);
      setQ(questions);
      if (mine?.submitted && mine.review) {
        // Already sent: open the earlier answers so they can be changed and sent again
        setSentBefore(mine.review.updated_at);
        setA({ ...emptyAnswers(questions), ...mine.review });
      } else {
        setA(draft ?? emptyAnswers(questions));
      }
    } catch (e: any) {
      setLoadError(e?.response?.data?.detail || 'Could not load the review form. Check your connection and try again.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const set = useCallback((patch: Partial<ReviewAnswers>) => {
    setError('');
    setA((cur) => {
      if (!cur) return cur;
      const next = { ...cur, ...patch };
      draft = next;
      return next;
    });
  }, []);

  const setAt = (key: 'sus_answers' | 'functionality_answers', i: number, v: number) => {
    if (!a) return;
    const arr = [...a[key]];
    arr[i] = v;
    set({ [key]: arr } as any);
  };

  // What is still missing on each step (empty text means the step is complete)
  const problem = useMemo(() => {
    if (!a || !q) return () => '';
    return (s: number): string => {
      switch (s) {
        case 0:
          if (role === 'student' && !a.grade_section.trim()) return 'Please enter your grade level and section.';
          if (!a.phone_model.trim()) return 'Please enter your phone brand and model.';
          return '';
        case 1:
          if (!a.overall_rating) return 'Please tap the stars to rate the app.';
          if (a.recommend_score === null) return 'Please choose a number from 0 to 10.';
          if (!a.would_use_again) return 'Please answer if you would use TLEQuest again.';
          return '';
        case 2:
          return a.sus_answers.every((x) => x > 0) ? '' : 'Please answer every statement (1 to 5).';
        case 3:
          return a.functionality_answers.every((x) => x > 0) ? '' : 'Please answer every statement (1 to 5).';
        case 4:
          return q.extra.every((e) => a.extra_answers[e.key] > 0) ? '' : 'Please answer every statement (1 to 5).';
        case 5:
          return q.comments.some((c) => c.required && !a[c.key].trim()) ? 'Please tell us what you liked most. A short answer is fine.' : '';
        default:
          return '';
      }
    };
  }, [a, q, role]);

  // Step indexes: 0 About, 1 Rating, 2 Usability(SUS), 3 Functionality, 4 Extra, 5 Checklist, 6 Comments
  const TOTAL = 7;
  const TITLES = ['About you', 'Your rating', 'Usability', 'Functionality', role === 'teacher' ? 'Your classroom' : 'Your practice', 'Feature checklist', 'Comments'];

  function next() {
    const p = step === 5 ? '' : problem(step === 6 ? 5 : step);
    if (p) { setError(p); return; }
    setError('');
    scroller.current?.scrollTo({ y: 0, animated: false });
    if (step < TOTAL - 1) setStep(step + 1);
    else submit();
  }

  function back() {
    setError('');
    scroller.current?.scrollTo({ y: 0, animated: false });
    if (step > 0) setStep(step - 1);
    else router.back();
  }

  async function submit() {
    if (!a) return;
    const p = problem(5);
    if (p) { setError(p); return; }
    setSending(true);
    setError('');
    try {
      await sendMyReview({ ...a, liked: a.liked.trim(), confusing: a.confusing.trim(), broken: a.broken.trim(), change: a.change.trim() });
      draft = null;
      setDone(true);
    } catch (e: any) {
      const data = e?.response?.data;
      const first = data && typeof data === 'object' ? Object.values(data).flat()[0] : null;
      setError(String(first || data?.detail || e?.message || 'Could not send your review. Please try again.'));
    } finally {
      setSending(false);
    }
  }

  function leave() {
    if (done || !a) { router.back(); return; }
    Alert.alert('Leave the review?', 'Your answers are kept while the app is open, so you can continue later.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Leave', onPress: () => router.back() },
    ]);
  }

  if (loadError || !q || !a) {
    return (
      <View style={[styles.screen, styles.center]}>
        {loadError ? (
          <>
            <Text style={styles.errText}>{loadError}</Text>
            <TouchableOpacity style={styles.primary} onPress={load}><Text style={styles.primaryText}>Try again</Text></TouchableOpacity>
            <TouchableOpacity style={styles.linkBtn} onPress={() => router.back()}><Text style={styles.linkText}>Go back</Text></TouchableOpacity>
          </>
        ) : (
          <BlockLoader />
        )}
      </View>
    );
  }

  if (done) {
    return (
      <View style={[styles.screen, styles.center, { padding: 28 }]}>
        <View style={styles.doneBadge}><Ionicons name="checkmark" size={44} color="#fff" /></View>
        <Text style={styles.doneTitle}>Thank you!</Text>
        <Text style={styles.doneText}>
          Your review was sent. It helps us make TLEQuest better for TLE classes. You can open this page again from {role === 'teacher' ? 'Settings' : 'Profile'} to change your answers.
        </Text>
        <TouchableOpacity style={[styles.primary, { marginTop: 22 }]} onPress={() => router.back()}>
          <Text style={styles.primaryText}>Done</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const last = step === TOTAL - 1;

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={leave} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={HEADER_TEXT} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Review the app</Text>
            <Text style={styles.headerSub}>Step {step + 1} of {TOTAL} · {TITLES[step]}</Text>
          </View>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${((step + 1) / TOTAL) * 100}%` }]} />
        </View>
      </View>

      <KeyboardSafe>
        <ScrollView
          ref={scroller}
          contentContainerStyle={{ padding: 18, paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === 0 && (
            <View style={styles.card}>
              <Text style={styles.lead}>
                Thank you for testing TLEQuest! Please use the app first, then answer honestly. There are no right or wrong answers. It takes about 5 to 8 minutes.
              </Text>
              {sentBefore ? (
                <View style={styles.note}>
                  <Ionicons name="information-circle" size={18} color={ORANGE} />
                  <Text style={styles.noteText}>You already sent a review. Sending again will replace your earlier answers.</Text>
                </View>
              ) : null}
              {role === 'student' ? (
                <Field label="Grade level and section *" value={a.grade_section} onChangeText={(v) => set({ grade_section: v })} placeholder="Example: Grade 8 - Stella" />
              ) : null}
              <Field label="Phone brand and model *" value={a.phone_model} onChangeText={(v) => set({ phone_model: v })} placeholder="Example: Samsung A15" />
              <Field label="Android version (if you know it)" value={a.android_version} onChangeText={(v) => set({ android_version: v })} placeholder="Example: 14" />
              <Text style={styles.hint}>
                {role === 'student'
                  ? 'Before you answer: open a quest, follow the steps and submit a photo.'
                  : 'Before you answer: create a quest, assign it and review a submission.'}
              </Text>
            </View>
          )}

          {step === 1 && (
            <View style={styles.card}>
              <Text style={styles.q}>How would you rate TLEQuest overall? *</Text>
              <View style={styles.stars}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <TouchableOpacity key={n} onPress={() => set({ overall_rating: n })} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}>
                    <Ionicons name={n <= a.overall_rating ? 'star' : 'star-outline'} size={44} color={n <= a.overall_rating ? GOLD : MUTED} />
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.q, { marginTop: 22 }]}>{q.recommend_label} *</Text>
              <View style={styles.numRow}>
                {Array.from({ length: 11 }, (_, i) => i).map((n) => (
                  <TouchableOpacity key={n} onPress={() => set({ recommend_score: n })} style={[styles.numBtn, a.recommend_score === n && styles.numBtnOn]}>
                    <Text style={[styles.numText, a.recommend_score === n && styles.numTextOn]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.ends}><Text style={styles.endText}>Not at all likely</Text><Text style={styles.endText}>Very likely</Text></View>

              <Text style={[styles.q, { marginTop: 22 }]}>{q.would_use_label} *</Text>
              <View style={styles.chipRow}>
                {q.would_use_choices.map((c) => (
                  <Chip key={c.value} label={c.label} on={a.would_use_again === c.value} onPress={() => set({ would_use_again: c.value })} />
                ))}
              </View>
            </View>
          )}

          {step === 2 && (
            <ScaleStep
              intro="Part A: Usability. Rate each statement. 1 = Strongly disagree, 5 = Strongly agree."
              items={q.sus.map((t, i) => ({ text: `${i + 1}. ${t}`, value: a.sus_answers[i] }))}
              onPick={(i, v) => setAt('sus_answers', i, v)}
            />
          )}

          {step === 3 && (
            <ScaleStep
              intro="Part B: Functionality. How much do you agree with each statement about the features? 1 = Strongly disagree, 5 = Strongly agree."
              items={q.functionality.map((f, i) => ({ text: `${i + 1}. ${f.text}`, value: a.functionality_answers[i] }))}
              onPick={(i, v) => setAt('functionality_answers', i, v)}
            />
          )}

          {step === 4 && (
            <ScaleStep
              intro={role === 'teacher' ? 'A few questions about using TLEQuest in your class. 1 = Strongly disagree, 5 = Strongly agree.' : 'A few questions about practising with TLEQuest. 1 = Strongly disagree, 5 = Strongly agree.'}
              items={q.extra.map((e) => ({ text: e.text, value: a.extra_answers[e.key] ?? 0 }))}
              onPick={(i, v) => set({ extra_answers: { ...a.extra_answers, [q.extra[i].key]: v } })}
            />
          )}

          {step === 5 && (
            <View style={styles.card}>
              <Text style={styles.lead}>Feature checklist. Leave a row blank if you did not try that feature.</Text>
              {q.features.map((f) => (
                <View key={f.key} style={styles.featRow}>
                  <Text style={styles.featLabel}>{f.label}</Text>
                  <View style={styles.chipRow}>
                    {q.checklist_choices.map((c) => {
                      const on = a.feature_checklist[f.key] === c.value;
                      return (
                        <Chip
                          key={c.value}
                          small
                          label={c.label}
                          on={on}
                          tone={c.value === 'full' ? 'good' : c.value === 'partly' ? 'warn' : 'bad'}
                          onPress={() => {
                            const next = { ...a.feature_checklist };
                            if (on) delete next[f.key]; else next[f.key] = c.value;
                            set({ feature_checklist: next });
                          }}
                        />
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          )}

          {step === 6 && (
            <View style={styles.card}>
              <Text style={styles.lead}>Last step. Short answers are fine.</Text>
              {q.comments.map((c) => (
                <Field
                  key={c.key}
                  label={c.label + (c.required ? ' *' : '')}
                  value={a[c.key]}
                  onChangeText={(v) => set({ [c.key]: v } as any)}
                  multiline
                />
              ))}
            </View>
          )}

          {error ? (
            <View style={styles.errBox}>
              <Ionicons name="alert-circle" size={18} color="#B3261E" />
              <Text style={styles.errBoxText}>{error}</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          <TouchableOpacity style={styles.backBtn} onPress={back} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={20} color={BROWN} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.primary, { flex: 1 }, sending && { opacity: 0.6 }]} onPress={next} disabled={sending} activeOpacity={0.85}>
            <Text style={styles.primaryText}>{sending ? 'Sending…' : last ? 'Send review' : 'Next'}</Text>
            {!sending && !last ? <Ionicons name="arrow-forward" size={18} color="#fff" /> : null}
          </TouchableOpacity>
        </View>
      </KeyboardSafe>
    </View>
  );
}

// ---------------------------------------------------------------- pieces
function Field({ label, value, onChangeText, placeholder, multiline }: {
  label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; multiline?: boolean;
}) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && { minHeight: 84, textAlignVertical: 'top' }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#B7A98E"
        multiline={multiline}
        maxLength={multiline ? 1000 : 80}
      />
    </View>
  );
}

function Chip({ label, on, onPress, small, tone }: { label: string; on: boolean; onPress: () => void; small?: boolean; tone?: 'good' | 'warn' | 'bad' }) {
  const bg = tone === 'good' ? GREEN : tone === 'warn' ? GOLD : tone === 'bad' ? '#EF4444' : BROWN;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[styles.chip, small && styles.chipSmall, on && { backgroundColor: bg, borderColor: bg }]}
    >
      <Text style={[styles.chipText, small && { fontSize: 12 }, on && { color: tone === 'warn' ? '#3A2B1A' : '#fff' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function ScaleStep({ intro, items, onPick }: { intro: string; items: { text: string; value: number }[]; onPick: (i: number, v: number) => void }) {
  return (
    <View style={styles.card}>
      <Text style={styles.lead}>{intro}</Text>
      <View style={styles.ends}><Text style={styles.endText}>1 Strongly disagree</Text><Text style={styles.endText}>5 Strongly agree</Text></View>
      {items.map((it, i) => (
        <View key={i} style={[styles.scaleItem, it.value === 0 && styles.scaleItemTodo]}>
          <Text style={styles.scaleText}>{it.text}</Text>
          <View style={styles.scaleRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <TouchableOpacity
                key={n}
                onPress={() => onPick(i, n)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`${n}`}
                accessibilityState={{ selected: it.value === n }}
                style={[styles.scaleBtn, it.value === n && styles.scaleBtnOn]}
              >
                <Text style={[styles.scaleBtnText, it.value === n && { color: '#fff' }]}>{n}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAGE },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { backgroundColor: HEADER_BG, paddingHorizontal: 16, paddingBottom: 16, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  closeBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.25)' },
  headerTitle: { fontSize: 20, fontWeight: '900', color: HEADER_TEXT },
  headerSub: { fontSize: 12, color: HEADER_TEXT, opacity: 0.85, marginTop: 1 },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.12)', marginTop: 12, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: '#fff' },

  card: { backgroundColor: '#fff', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: LINE },
  lead: { fontSize: 14, lineHeight: 21, color: BROWN },
  hint: { marginTop: 16, fontSize: 12, color: MUTED, fontStyle: 'italic' },
  note: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#FFF4E5', borderRadius: 12, padding: 10, marginTop: 12 },
  noteText: { flex: 1, fontSize: 12, color: BROWN },
  q: { fontSize: 15, fontWeight: '800', color: BROWN },
  label: { fontSize: 13, fontWeight: '800', color: BROWN, marginBottom: 6 },
  input: { backgroundColor: PAGE, borderRadius: 12, borderWidth: 1, borderColor: LINE, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: '#3A2B1A' },

  stars: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingHorizontal: 4 },
  numRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  numBtn: { width: 36, height: 40, borderRadius: 10, borderWidth: 1.5, borderColor: LINE, alignItems: 'center', justifyContent: 'center', backgroundColor: PAGE },
  numBtnOn: { backgroundColor: BROWN, borderColor: BROWN },
  numText: { fontSize: 14, fontWeight: '800', color: BROWN },
  numTextOn: { color: '#fff' },
  ends: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  endText: { fontSize: 11, color: MUTED, fontWeight: '700' },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { borderRadius: 999, borderWidth: 1.5, borderColor: LINE, backgroundColor: PAGE, paddingHorizontal: 16, paddingVertical: 9 },
  chipSmall: { paddingHorizontal: 11, paddingVertical: 6 },
  chipText: { fontSize: 13, fontWeight: '800', color: BROWN },

  scaleItem: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: LINE, borderStyle: 'dashed' },
  scaleItemTodo: {},
  scaleText: { fontSize: 14, lineHeight: 20, color: BROWN, fontWeight: '600' },
  scaleRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  scaleBtn: { flex: 1, height: 42, borderRadius: 12, borderWidth: 1.5, borderColor: LINE, backgroundColor: PAGE, alignItems: 'center', justifyContent: 'center' },
  scaleBtnOn: { backgroundColor: ORANGE, borderColor: ORANGE },
  scaleBtnText: { fontSize: 15, fontWeight: '900', color: BROWN },

  featRow: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: LINE, borderStyle: 'dashed' },
  featLabel: { fontSize: 14, fontWeight: '700', color: BROWN },

  errBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FDECEA', borderRadius: 12, padding: 12, marginTop: 14 },
  errBoxText: { flex: 1, fontSize: 13, color: '#B3261E', fontWeight: '600' },
  errText: { color: '#B3261E', textAlign: 'center', marginBottom: 16, paddingHorizontal: 24 },

  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingTop: 10, backgroundColor: PAGE, borderTopWidth: 1, borderTopColor: LINE },
  backBtn: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  primary: { height: 52, borderRadius: 16, backgroundColor: ORANGE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24 },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  linkBtn: { marginTop: 14, padding: 8 },
  linkText: { color: BROWN, fontWeight: '800', textDecorationLine: 'underline' },

  doneBadge: { width: 88, height: 88, borderRadius: 44, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 5, borderBottomColor: DARK_GREEN },
  doneTitle: { fontSize: 28, fontWeight: '900', color: BROWN, marginTop: 18 },
  doneText: { fontSize: 14, lineHeight: 21, color: BROWN, textAlign: 'center', marginTop: 8 },
});
