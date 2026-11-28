// mobile/src/components/SubmitOutputCard.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, Modal, Image, ActivityIndicator, StyleSheet,
} from 'react-native';
import { T } from '../theme/theme';
import { useCameraPermissions } from 'expo-camera';
import CameraCapture from './CameraCapture';
import { useCoachTarget, useScreenTour } from './CoachTour';
import { Ionicons } from '@expo/vector-icons';
import { classifyImage, ClassificationResult } from '../ml/classifier';
import { useAuth } from '../context/AuthContext';
import { enqueueSubmission, flushQueue, getItemStatus, discardSubmission } from '../utils/submissionQueue';
import { QuestProgressDetail } from '../types/assignments';
import { getSubmissions } from '../api/submissions';
import TableSettingReference, { ReferenceButton } from './TableSettingReference';
import { Submission } from '../types/submissions';

const BROWN = T('#5C2C16');
const GREEN = '#22C55E';
const ORANGE = T('#EA580C');

// When the model can't run (e.g. Expo Go, no dev build), send the photo to the
// teacher as FOR REVIEW instead of failing. Set to false before the defense so a
// broken classifier is never hidden.
const ALLOW_FALLBACK = false;

// Quick AI check right after every photo is taken, so the student can fix the table and retake before submitting.
// There is no limit on retakes.

// What the quick check tells the student. It never blocks Submit: the teacher makes the final decision.
type Pre = { uri: string; status: 'checking' | 'ok' | 'review' | 'unavailable' };

function feedbackFor(label: string): string {
  return label === 'ACCEPTED'
    ? 'Great work! Our AI found your table setup complete. Your teacher will review it too.'
    : 'Our AI flagged this output for a closer look. Your teacher will review it and send feedback.';
}

function errorText(e: any): string {
  const data = e?.response?.data;
  if (data) {
    if (data.detail) return data.detail;
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof data === 'string') return data;
  }
  return e?.message || 'Could not submit. Please try again.';
}

interface Props {
  progress: QuestProgressDetail;
}

/** Renders nothing; shows the "send your photo" tip the first time the camera card appears. */
function SubmitTip() {
  useScreenTour('student-submit');
  return null;
}

export default function SubmitOutputCard({ progress }: Props) {
  const target = useCoachTarget();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<{
    result: ClassificationResult;
    aiUnavailable: boolean;
    queued?: boolean; // saved on the phone, will be sent when signal returns
  } | null>(null);
  const { user } = useAuth();
  // The group's submission for this quest (photo, AI result, teacher review). One submission per quest:
  // after it is sent there is no camera and no "submit another" button, only the result.
  const [sub, setSub] = useState<Submission | null>(null);
  const [refOpen, setRefOpen] = useState(false); // sample table setting to compare against before submitting
  const [zoomOpen, setZoomOpen] = useState(false); // full-screen view of the submitted photo
  // Quick check of the photo that was just taken (before Submit)
  const [pre, setPre] = useState<Pre | null>(null);
  const preRef = useRef<{ uri: string; promise: Promise<ClassificationResult | null> } | null>(null);

  const loadSub = useCallback(async () => {
    try {
      const all = await getSubmissions();
      const mine = all
        .filter((x) => x.quest_assignment === progress.quest_assignment)
        .sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime());
      setSub(mine[0] ?? null);
    } catch {
      // keep whatever we already show; the result still comes from the progress data
    }
  }, [progress.quest_assignment]);

  // Already submitted (or reviewed) when the screen opens: load the photo + AI result
  useEffect(() => {
    if (progress.review_status !== 'none') loadSub();
  }, [progress.review_status, progress.quest_assignment, loadSub]);

  async function openCamera() {
    setError('');
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setError('Camera permission is needed to take a photo of your output.');
        return;
      }
    }
    setCameraOpen(true);
  }

  // Called by the camera screen with the photo that was just taken
  function handleCaptured(uri: string) {
    setPhotoUri(uri);
    setSubmitted(null);
    setError('');
    setCameraOpen(false);

    // Quick AI check so the student sees the result before submitting
    setPre({ uri, status: 'checking' });
    const promise = classifyImage(uri).catch(() => null);
    preRef.current = { uri, promise };
    promise.then((res) => {
      if (preRef.current?.uri !== uri) return; // a newer photo (or Cancel) replaced this one
      if (!res) setPre({ uri, status: 'unavailable' });
      else setPre({ uri, status: res.label === 'ACCEPTED' ? 'ok' : 'review' });
    });
  }

  function clearPhoto() {
    setPhotoUri(null);
    setPre(null);
    preRef.current = null;
    setError('');
  }

  async function handleSubmit() {
    if (!photoUri || isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      // 1. AI check on the phone. Reuse the quick check of THIS photo if it already ran (or is still running);
      // the saved result always belongs to the photo that is actually submitted.
      setStage('Checking your output with AI...');
      let result: ClassificationResult;
      let aiUnavailable = false;
      const cached =
        preRef.current && preRef.current.uri === photoUri ? await preRef.current.promise : null;
      if (cached) {
        result = cached;
      } else {
        try {
          result = await classifyImage(photoUri);
        } catch (e: any) {
          if (!ALLOW_FALLBACK) throw e;
          aiUnavailable = true;
          result = {
            label: 'FOR REVIEW',
            confidence: 0,
            probabilities: { ACCEPTED: 0, 'FOR REVIEW': 0 },
            elapsedMs: 0,
          };
        }
      }

      // 2. Save the submission on the phone first, so a weak signal can never lose it
      if (!user) throw new Error('Please log in again.');
      setStage('Saving your submission...');
      const saved = await enqueueSubmission(
        user.id,
        {
          quest_assignment: progress.quest_assignment,
          classifier_result: result.label,
          confidence_score: result.confidence,
          generated_feedback: feedbackFor(result.label),
        },
        photoUri
      );

      // 3. Try to send it now (uploads the photo, then creates the submission)
      setStage('Sending to your teacher...');
      await flushQueue(user.id);
      const status = await getItemStatus(user.id, saved.id);

      if (status.state === 'failed') {
        await discardSubmission(user.id, saved.id);
        throw new Error(status.message);
      }

      setSubmitted({ result, aiUnavailable, queued: status.state === 'pending' });
      setPhotoUri(null);
      setPre(null);
      preRef.current = null;
      if (status.state !== 'pending') loadSub();
    } catch (e: any) {
      setError(errorText(e));
    } finally {
      setIsSubmitting(false);
      setStage('');
    }
  }

  // ---- Submitted (just now, or earlier): show the RESULT of the group's output, then the teacher's review.
  // No camera and no "submit another photo": a quest has one submission. ----
  const justSent = !!submitted && !submitted.queued;
  if (progress.review_status === 'reviewed' || progress.review_status === 'waiting' || justSent) {
    const reviewed = progress.review_status === 'reviewed';
    const label = sub?.classifier_result ?? submitted?.result.label ?? '';
    const score = sub?.confidence_score ?? submitted?.result.confidence ?? 0;
    const accepted = label === 'ACCEPTED';
    const aiChecked = !!label && score > 0;
    const stars = progress.teacher_rating ?? sub?.teacher_rating ?? 0;
    const note = progress.teacher_feedback || sub?.teacher_feedback || '';
    const aiColor = accepted ? GREEN : ORANGE;
    return (
      <View style={styles.card}>
        <Ionicons name={reviewed ? 'checkmark-circle' : 'time'} size={44} color={reviewed ? GREEN : ORANGE} />
        <Text style={styles.title}>{reviewed ? 'Quest\nCompleted!' : 'Submitted!'}</Text>

        {/* Your group's submitted output */}
        {sub?.image_url ? (
          <TouchableOpacity
            style={{ width: '100%' }}
            activeOpacity={0.9}
            onPress={() => setZoomOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open the submitted photo in full screen"
          >
            <Image source={{ uri: sub.image_url }} style={styles.resultPhoto} />
            <View style={styles.zoomHint}>
              <Ionicons name="expand-outline" size={14} color="#fff" />
            </View>
          </TouchableOpacity>
        ) : null}

        <View style={styles.resultBox}>
          <Text style={styles.sectionHead}>AI RESULT</Text>
          {aiChecked ? (
            <>
              <Text style={[styles.resultLabel, { color: aiColor, marginTop: 2 }]}>{accepted ? 'Accepted' : 'For review'}</Text>
              <Text style={styles.resultNote}>{feedbackFor(label)}</Text>
            </>
          ) : (
            <Text style={styles.resultNote}>The AI check was not available, so your teacher reviews your output directly.</Text>
          )}
        </View>

        <View style={[styles.resultBox, { marginTop: 10 }]}>
          <Text style={styles.sectionHead}>TEACHER REVIEW</Text>
          {reviewed ? (
            <>
              {stars > 0 ? (
                <View style={{ flexDirection: 'row', gap: 2, marginVertical: 6 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Ionicons key={n} name={n <= stars ? 'star' : 'star-outline'} size={22} color={ORANGE} />
                  ))}
                </View>
              ) : null}
              {note ? <Text style={styles.resultNote}>{note}</Text> : null}
              <Text style={styles.resultNote}>Your points and badge have been added.</Text>
            </>
          ) : (
            <Text style={styles.resultNote}>
              Waiting for your teacher. You will get a notification when the review is ready.
            </Text>
          )}
        </View>

        {/* Tap the photo to see it big; tap anywhere to close */}
        <Modal visible={zoomOpen} transparent animationType="fade" onRequestClose={() => setZoomOpen(false)}>
          <TouchableOpacity style={styles.zoomOverlay} activeOpacity={1} onPress={() => setZoomOpen(false)}>
            {sub?.image_url ? <Image source={{ uri: sub.image_url }} style={styles.zoomImage} resizeMode="contain" /> : null}
            <View style={styles.zoomClose}>
              <Ionicons name="close" size={22} color="#fff" />
            </View>
          </TouchableOpacity>
        </Modal>
      </View>
    );
  }

  // The teacher asked the group to submit again (1-3 stars, or "allow resubmit"). Show why, then the camera card.
  const resubmit = progress.review_status === 'resubmit';
  const resubStars = progress.teacher_rating ?? sub?.teacher_rating ?? 0;
  const resubNote = progress.teacher_feedback || sub?.teacher_feedback || '';
  const resubBanner = resubmit ? (
    <View style={styles.resubBox}>
      <Text style={styles.sectionHead}>YOUR TEACHER'S REVIEW</Text>
      {resubStars > 0 ? (
        <View style={{ flexDirection: 'row', gap: 2, marginVertical: 6 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Ionicons key={n} name={n <= resubStars ? 'star' : 'star-outline'} size={20} color={ORANGE} />
          ))}
        </View>
      ) : null}
      {resubNote ? <Text style={styles.resultNote}>{resubNote}</Text> : null}
      <Text style={[styles.resultNote, { fontWeight: '700', color: ORANGE }]}>
        {resubStars >= 4
          ? 'Your teacher allowed you to submit again if you want to improve it.'
          : 'Your teacher asked your group to redo it. Fix your table setup and submit a new photo.'}
      </Text>
    </View>
  ) : null;

  // ---- Not the leader: no buttons, just the explanation ----
  if (!progress.is_group_leader) {
    return (
      <View style={styles.card}>
        <Text style={styles.congrats}>{resubmit ? 'Resubmission' : 'Congratulations!'}</Text>
        <Text style={styles.title}>{resubmit ? 'Try\nAgain' : 'All Steps\nCompleted!'}</Text>
        {resubBanner}
        <Text style={styles.body}>
          {resubmit
            ? 'Help your group fix the table setup. Your group leader will submit the new photo.'
            : "You have completed all steps for this quest! Your group leader will submit your group's final output. Keep it up and good luck!"}
        </Text>
      </View>
    );
  }

  // The leader can only submit when every group member has finished (the server enforces it too)
  const waitingOn = progress.group_progress?.pending_names ?? [];
  if (waitingOn.length > 0 && !submitted) {
    return (
      <View style={styles.card}>
        <Ionicons name="people" size={40} color={ORANGE} />
        <Text style={styles.title}>Almost there!</Text>
        <Text style={styles.body}>
          You can submit your group's final output once every member has finished all the steps.
          Still working: {waitingOn.join(', ')}.
        </Text>
        <View style={[styles.orangeButton, styles.disabledButton]} accessibilityState={{ disabled: true }}>
          <Text style={styles.orangeButtonText}>Submit Now</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card} {...target('submit-card')}>
      <SubmitTip />
      <Text style={styles.congrats}>{resubmit ? 'Resubmission' : 'Congratulations!'}</Text>
      <Text style={styles.title}>{resubmit ? 'Fix it &\nResubmit' : 'All Steps\nCompleted!'}</Text>
      {resubBanner}
      <Text style={styles.body}>
        {resubmit
          ? 'Fix your table setup, then take a clear photo of the new setup and submit it.'
          : 'Submit your final output to finish the quest. Take a clear photo of your table setup. AI will verify your work automatically.'}
      </Text>

      {submitted ? (
        <View style={styles.resultBox}>
          <Ionicons
            name={submitted.queued ? 'cloud-upload-outline' : submitted.result.label === 'ACCEPTED' ? 'checkmark-circle' : 'time'}
            size={34}
            color={submitted.queued ? BROWN : submitted.result.label === 'ACCEPTED' ? GREEN : ORANGE}
          />
          <Text style={[styles.resultLabel, { color: submitted.queued ? BROWN : submitted.result.label === 'ACCEPTED' ? GREEN : ORANGE }]}>
            {submitted.queued ? 'SAVED ON YOUR PHONE' : submitted.result.label}
          </Text>
          <Text style={styles.resultNote}>
            {submitted.queued
              ? 'There is no signal right now. Your photo is saved on this phone and will be sent to your teacher automatically when the signal returns. You can close this screen.'
              : submitted.aiUnavailable
              ? 'AI check is not available on this device, so your teacher will review your output directly.'
              : feedbackFor(submitted.result.label)}
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.dashedBox}>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.preview} />
            ) : (
              <Ionicons name="camera-outline" size={40} color={BROWN} />
            )}
            {photoUri && pre && pre.uri === photoUri && pre.status !== 'unavailable' ? (
              <View
                style={[
                  styles.precheckBox,
                  pre.status === 'ok' && styles.precheckOk,
                  pre.status === 'review' && styles.precheckReview,
                ]}
              >
                {pre.status === 'checking' ? (
                  <View style={styles.precheckRow}>
                    <ActivityIndicator size="small" color={BROWN} />
                    <Text style={styles.precheckTitle}>Checking your setup...</Text>
                  </View>
                ) : pre.status === 'ok' ? (
                  <>
                    <View style={styles.precheckRow}>
                      <Ionicons name="checkmark-circle" size={18} color={GREEN} />
                      <Text style={[styles.precheckTitle, { color: '#15803D' }]}>Looks good!</Text>
                    </View>
                    <Text style={styles.precheckText}>Submit it, or retake if you want a better photo.</Text>
                  </>
                ) : (
                  <>
                    <View style={styles.precheckRow}>
                      <Ionicons name="alert-circle" size={18} color={ORANGE} />
                      <Text style={[styles.precheckTitle, { color: ORANGE }]}>Not sure about this one</Text>
                    </View>
                    <Text style={styles.precheckText}>
                      Compare with the sample table setting, then retake it. Or submit and your teacher will check it.
                    </Text>
                  </>
                )}
              </View>
            ) : (
              <Text style={styles.dashedText}>
                {photoUri ? 'Looks good? Submit it, or retake.' : 'Take a photo of your finished table setup'}
              </Text>
            )}
            {(progress.quest_reference_setups?.length ?? 0) > 0 ? <ReferenceButton onPress={() => setRefOpen(true)} /> : null}
            <TouchableOpacity style={styles.orangeButton} onPress={openCamera} disabled={isSubmitting}>
              <Text style={styles.orangeButtonText}>{photoUri ? 'Retake' : 'Take a Photo'}</Text>
            </TouchableOpacity>
            {/* Cancel: throw the photo away and go back to the start (nothing is sent) */}
            {photoUri ? (
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={clearPhoto}
                disabled={isSubmitting}
                accessibilityRole="button"
                accessibilityLabel="Cancel and remove this photo"
              >
                <Text style={[styles.cancelButtonText, isSubmitting && { opacity: 0.4 }]}>Cancel</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.submitBox}>
            <Text style={styles.submitTitle}>Submit for AI verification?</Text>
            <Text style={styles.submitSub}>Your image will be analyzed by AI. Results appear within seconds.</Text>
            <TouchableOpacity
              style={[styles.orangeButton, !photoUri && styles.disabledButton]}
              onPress={handleSubmit}
              disabled={!photoUri || isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.orangeButtonText}>Submit Now</Text>
              )}
            </TouchableOpacity>
            {isSubmitting && stage ? <Text style={styles.stageText}>{stage}</Text> : null}
          </View>
        </>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <TableSettingReference visible={refOpen} setups={progress.quest_reference_setups ?? []} onClose={() => setRefOpen(false)} />

      {/* In-app camera: no gallery, the photo has to be taken live */}
      <CameraCapture
        visible={cameraOpen}
        title={progress.quest_title}
        onClose={() => setCameraOpen(false)}
        onCaptured={handleCaptured}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFBEB', borderRadius: 20, borderWidth: 2, borderColor: ORANGE, padding: 20, alignItems: 'center' },
  congrats: { fontSize: 13, fontWeight: '700', color: GREEN, marginBottom: 4 },
  title: { fontSize: 28, fontWeight: '900', color: ORANGE, textAlign: 'center', lineHeight: 33, marginBottom: 10 },
  body: { fontSize: 12, color: '#666', textAlign: 'center', lineHeight: 18, marginBottom: 14 },

  dashedBox: { width: '100%', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B8A671', borderRadius: 14, padding: 14, alignItems: 'center', marginBottom: 12 },
  dashedText: { fontSize: 11, color: T('#8A6A2A'), textAlign: 'center', marginVertical: 8 },
  preview: { width: 150, height: 150, borderRadius: 12 },

  precheckBox: { width: '100%', borderRadius: 12, padding: 12, marginVertical: 8, backgroundColor: '#FFF', borderWidth: 1.5, borderColor: '#E7DCC0' },
  precheckOk: { borderColor: GREEN, backgroundColor: '#F0FDF4' },
  precheckReview: { borderColor: ORANGE, backgroundColor: '#FFF7ED' },
  precheckRow: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' },
  precheckTitle: { fontSize: 14, fontWeight: '800', color: BROWN },
  precheckText: { fontSize: 11, color: '#666', textAlign: 'center', marginTop: 6, lineHeight: 16 },
  precheckTip: { fontSize: 11, color: '#666', marginTop: 3, lineHeight: 16 },
  precheckCount: { fontSize: 10, color: T('#8A6A2A'), textAlign: 'center', marginTop: 8, fontStyle: 'italic' },

  submitBox: { width: '100%', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B8A671', borderRadius: 14, padding: 14, alignItems: 'center', backgroundColor: '#FFF7D6' },
  submitTitle: { fontSize: 14, fontWeight: '800', color: BROWN, marginBottom: 4 },
  submitSub: { fontSize: 11, color: T('#8A6A2A'), textAlign: 'center', marginBottom: 10 },
  stageText: { fontSize: 11, color: T('#8A6A2A'), marginTop: 8, fontStyle: 'italic' },

  orangeButton: { backgroundColor: ORANGE, borderRadius: 10, paddingHorizontal: 22, paddingVertical: 10, minWidth: 120, alignItems: 'center' },
  orangeButtonText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  disabledButton: { backgroundColor: '#E5B999' },
  secondaryButton: { marginTop: 14, borderWidth: 1.5, borderColor: ORANGE, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 8 },
  secondaryButtonText: { color: ORANGE, fontWeight: '700', fontSize: 12 },
  cancelButton: { marginTop: 10, paddingVertical: 8, paddingHorizontal: 24 },
  cancelButtonText: { color: T('#8A6A2A'), fontWeight: '700', fontSize: 13, textDecorationLine: 'underline' },

  zoomHint: { position: 'absolute', right: 10, bottom: 22, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  zoomOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  zoomImage: { width: '100%', height: '85%' },
  zoomClose: { position: 'absolute', top: 48, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  resultPhoto: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14, marginBottom: 12, backgroundColor: '#EADEC9' },
  sectionHead: { fontSize: 10, fontWeight: '800', color: T('#8A6A2A'), letterSpacing: 0.8 },
  resultBox: { width: '100%', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, padding: 18 },
  resultLabel: { fontSize: 22, fontWeight: '900', marginTop: 6 },
  resubBox: { width: '100%', alignItems: 'center', backgroundColor: '#FFF1E6', borderRadius: 14, padding: 14, marginBottom: 14 },
  resultNote: { fontSize: 12, color: '#666', textAlign: 'center', marginTop: 8, lineHeight: 18 },

  errorText: { color: '#B3261E', fontSize: 12, marginTop: 12, textAlign: 'center' },

});