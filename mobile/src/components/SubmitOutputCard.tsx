// mobile/src/components/SubmitOutputCard.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, Modal, Image, ActivityIndicator, StyleSheet, Platform, useWindowDimensions, Alert, Linking,
} from 'react-native';
import { COLORS, FONT, AVATAR_PALETTE } from '../theme/theme';
import { PressableScale } from './Motion';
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

// Café chalkboard look (QuestOverview canvas)
const MAX_CONTENT_W = 560;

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

function Stars({ n, size }: { n: number; size: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }} accessible accessibilityLabel={`${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} name={i <= n ? 'star' : 'star-outline'} size={size} color={i <= n ? COLORS.gold : COLORS.goldDark} />
      ))}
    </View>
  );
}

/** Teacher's note on lined notebook paper. */
function TeacherNote({ stars, note, line, z }: { stars: number; note: string; line: string; z: (v: number) => number }) {
  return (
    <View style={[styles.note, { padding: z(12), paddingLeft: z(16) }]}>
      {/* notebook lines */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {Array.from({ length: 12 }).map((_, i) => (
          <View key={i} style={[styles.noteLine, { top: z(26) * (i + 1) }]} />
        ))}
      </View>
      <View style={styles.noteHead}>
        <Text style={[styles.noteKicker, { fontSize: z(11) }]}>YOUR TEACHER’S REVIEW</Text>
        {stars > 0 ? <Stars n={stars} size={z(20)} /> : null}
      </View>
      {note ? <Text style={[styles.noteHand, { fontSize: z(26), lineHeight: z(30), marginTop: z(6) }]}>{note}</Text> : null}
      <Text style={[styles.noteBody, { fontSize: z(13), lineHeight: z(19), marginTop: z(4) }]}>{line}</Text>
    </View>
  );
}

export default function SubmitOutputCard({ progress }: Props) {
  const target = useCoachTarget();
  const { width: winW } = useWindowDimensions();
  const k = Math.max(0.82, Math.min(Math.min(winW, MAX_CONTENT_W) / 390, 1.22));
  const z = (v: number) => Math.round(v * k);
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
        if (!res.canAskAgain) {
          // Android/iOS stop showing the permission prompt after the camera was denied (twice on Android,
          // or "Don't allow" on iOS). The only way back is the app's settings page.
          Alert.alert(
            'Turn on the camera',
            'The camera is blocked for TLEQuest. Open Settings › Permissions › Camera and choose "Allow", then come back and tap "Take a photo" again.',
            [
              { text: 'Not now', style: 'cancel' },
              { text: 'Open Settings', onPress: () => { Linking.openSettings().catch(() => {}); } },
            ],
          );
          setError('The camera is blocked. Allow it in your phone’s Settings to take the photo.');
        } else {
          setError('Camera permission is needed to take a photo of your output.');
        }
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
    return (
      <View style={[styles.board, { padding: z(16), borderWidth: z(7) }]}>
        <Ionicons name={reviewed ? 'ribbon' : 'time-outline'} size={z(34)} color={COLORS.goldLight} />
        <Text style={[styles.kicker, { fontSize: z(11), color: reviewed ? COLORS.chalkMint : COLORS.chalkMuted }]}>
          {reviewed ? 'SERVED' : 'SENT TO YOUR TEACHER'}
        </Text>
        <Text style={[styles.title, { fontSize: z(38), lineHeight: z(42) }]}>{reviewed ? 'Quest complete!' : 'Submitted!'}</Text>

        {/* Your group's submitted output */}
        {sub?.image_url ? (
          <PressableScale
            onPress={() => setZoomOpen(true)}
            scaleTo={0.97}
            accessibilityRole="button"
            accessibilityLabel="Open the submitted photo in full screen"
            style={[styles.photoFrame, { padding: z(6), paddingBottom: z(4), marginTop: z(14) }]}
          >
            <Image source={{ uri: sub.image_url }} style={styles.resultPhoto} />
            <View style={styles.photoCaptionRow}>
              <Text style={[styles.photoCaption, { fontSize: z(17) }]}>your group’s table</Text>
              <Ionicons name="expand-outline" size={z(15)} color={COLORS.muted} />
            </View>
          </PressableScale>
        ) : null}

        {/* AI result on a small paper slip */}
        <View style={[styles.slip, { padding: z(12), marginTop: z(14) }]}>
          <Text style={[styles.slipKicker, { fontSize: z(11) }]}>KITCHEN AI</Text>
          {aiChecked ? (
            <>
              <View style={[styles.rowC, { gap: 6, marginTop: z(4) }]}>
                <Ionicons name={accepted ? 'checkmark-circle' : 'alert-circle'} size={z(20)} color={accepted ? COLORS.greenBright : COLORS.flagged} />
                <Text style={[styles.slipResult, { fontSize: z(18), color: accepted ? COLORS.greenText : COLORS.flagged }]}>
                  {accepted ? 'Accepted' : 'For review'}
                </Text>
              </View>
              <Text style={[styles.slipBody, { fontSize: z(13), lineHeight: z(19) }]}>{feedbackFor(label)}</Text>
            </>
          ) : (
            <Text style={[styles.slipBody, { fontSize: z(13), lineHeight: z(19) }]}>The AI check was not available, so your teacher reviews your output directly.</Text>
          )}
        </View>

        <View style={{ alignSelf: 'stretch', marginTop: z(12) }}>
          {reviewed ? (
            <TeacherNote stars={stars} note={note} line="Your points and badge have been added." z={z} />
          ) : (
            <View style={[styles.waitRow, { padding: z(12) }]}>
              <Ionicons name="notifications-outline" size={z(18)} color={COLORS.goldLight} />
              <Text style={[styles.boardBody, { fontSize: z(14), lineHeight: z(20), flex: 1, textAlign: 'left' }]}>
                Waiting for your teacher. You’ll get a notification when the review is ready.
              </Text>
            </View>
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
    <View style={{ alignSelf: 'stretch', marginTop: z(14) }}>
      <TeacherNote
        stars={resubStars}
        note={resubNote}
        line={resubStars >= 4
          ? 'Your teacher allowed you to submit again if you want to improve it.'
          : 'Fix your group’s table setting, then send a new photo.'}
        z={z}
      />
    </View>
  ) : null;

  // ---- Not the leader: no buttons, just the explanation ----
  if (!progress.is_group_leader) {
    return (
      <View style={[styles.board, { padding: z(16), borderWidth: z(7) }]}>
        <Ionicons name={resubmit ? 'refresh' : 'restaurant'} size={z(32)} color={COLORS.goldLight} />
        <Text style={[styles.kicker, { fontSize: z(11), color: resubmit ? COLORS.chalkPink : COLORS.chalkMint }]}>
          {resubmit ? 'RESUBMISSION' : 'ALL STEPS DONE'}
        </Text>
        <Text style={[styles.title, { fontSize: z(38), lineHeight: z(42) }]}>{resubmit ? 'Let’s try again' : 'Nice work!'}</Text>
        {resubBanner}
        <Text style={[styles.boardBody, { fontSize: z(14), lineHeight: z(20), marginTop: z(10) }]}>
          {resubmit
            ? 'Help your group fix the table setting. Your group leader will send the new photo.'
            : 'You finished every step. Your group leader will send your group’s final photo.'}
        </Text>
      </View>
    );
  }

  // The leader can only submit when every group member has finished (the server enforces it too)
  const waitingOn = progress.group_progress?.pending_names ?? [];
  if (waitingOn.length > 0 && !submitted) {
    const cols = winW >= 600 ? 6 : 4;
    return (
      <View style={[styles.board, { padding: z(16), borderWidth: z(7) }]}>
        <Ionicons name="people-outline" size={z(34)} color={COLORS.goldLight} />
        <Text style={[styles.title, { fontSize: z(38), lineHeight: z(42), marginTop: z(4) }]}>Almost there!</Text>
        <Text style={[styles.boardBody, { fontSize: z(14), lineHeight: z(20), marginTop: z(8) }]}>
          You can send your group’s final photo once every member finishes all the steps.
        </Text>
        <Text style={[styles.kicker, { fontSize: z(11), marginTop: z(14), color: COLORS.chalkMuted }]}>STILL WORKING</Text>
        <View style={[styles.grid, { marginTop: z(10), rowGap: z(10) }]}>
          {waitingOn.map((name, i) => (
            <View key={`${name}-${i}`} style={{ width: `${100 / cols}%`, paddingHorizontal: z(5) }}>
              <View style={[styles.polaroid, { padding: z(4), paddingBottom: z(2), transform: [{ rotate: ['-4deg', '3deg', '-2deg', '4deg'][i % 4] }] }]}>
                <View style={[styles.avatar, { backgroundColor: AVATAR_PALETTE[i % AVATAR_PALETTE.length] }]}>
                  <Text style={[styles.avatarText, { fontSize: z(22) }]}>{(name.trim()[0] || '?').toUpperCase()}</Text>
                </View>
                <Text style={[styles.polaroidName, { fontSize: z(16) }]} numberOfLines={1}>{name.split(' ')[0]}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={[styles.btn, styles.btnOff, { minHeight: z(50), marginTop: z(18) }]} accessibilityState={{ disabled: true }}>
          <Ionicons name="lock-closed" size={z(16)} color={COLORS.chalkMuted} />
          <Text style={[styles.btnText, { fontSize: z(15), color: COLORS.chalkMuted }]}>Submit unlocks when everyone’s done</Text>
        </View>
      </View>
    );
  }

  const precheck = photoUri && pre && pre.uri === photoUri && pre.status !== 'unavailable' ? pre : null;

  return (
    <View style={[styles.board, { padding: z(16), borderWidth: z(7) }]} {...target('submit-card')}>
      <SubmitTip />
      <Text style={[styles.kicker, { fontSize: z(11), color: resubmit ? COLORS.chalkPink : COLORS.chalkMint }]}>
        {resubmit ? 'RESUBMISSION' : 'ALL STEPS DONE'}
      </Text>
      <Text style={[styles.title, { fontSize: z(38), lineHeight: z(42) }]}>{resubmit ? 'Fix it & resubmit' : 'Serve it up!'}</Text>
      {resubBanner}
      {!resubmit ? (
        <Text style={[styles.boardBody, { fontSize: z(14), lineHeight: z(20), marginTop: z(8) }]}>
          Send one clear photo of your finished table to complete the quest.
        </Text>
      ) : null}

      {submitted ? (
        // only reached when the photo was saved on the phone (no signal)
        <View style={[styles.slip, { padding: z(14), marginTop: z(16), alignItems: 'center' }]}>
          <Ionicons name="cloud-upload-outline" size={z(30)} color={COLORS.ink} />
          <Text style={[styles.slipResult, { fontSize: z(18), color: COLORS.ink, marginTop: z(4) }]}>Saved on your phone</Text>
          <Text style={[styles.slipBody, { fontSize: z(13), lineHeight: z(19), textAlign: 'center' }]}>
            There’s no signal right now. Your photo will be sent to your teacher automatically when the signal returns. You can close this screen.
          </Text>
        </View>
      ) : (
        <>
          <View style={[styles.dashed, { padding: z(16), marginTop: z(16) }]}>
            {photoUri ? (
              <View style={[styles.photoFrame, { width: z(180), padding: z(6), paddingBottom: z(4), transform: [{ rotate: '-2deg' }] }]}>
                <Image source={{ uri: photoUri }} style={{ width: '100%', aspectRatio: 4 / 3 }} />
                <Text style={[styles.photoCaption, { fontSize: z(17), textAlign: 'center' }]}>new photo</Text>
              </View>
            ) : (
              <>
                <Ionicons name="camera-outline" size={z(36)} color={COLORS.chalk} />
                <Text style={[styles.boardBody, { fontSize: z(14), lineHeight: z(20), marginTop: z(6) }]}>
                  Take one clear photo of the whole table from above.
                </Text>
              </>
            )}

            {precheck ? (
              <View
                style={[
                  styles.precheck,
                  { padding: z(10), marginTop: z(12) },
                  precheck.status === 'ok' && { borderColor: COLORS.chalkMint },
                  precheck.status === 'review' && { borderColor: COLORS.goldLight },
                ]}
              >
                {precheck.status === 'checking' ? (
                  <View style={[styles.rowC, { gap: 8 }]}>
                    <ActivityIndicator size="small" color={COLORS.chalk} />
                    <Text style={[styles.precheckTitle, { fontSize: z(14) }]}>Checking your setup…</Text>
                  </View>
                ) : precheck.status === 'ok' ? (
                  <>
                    <View style={[styles.rowC, { gap: 6 }]}>
                      <Ionicons name="checkmark-circle" size={z(18)} color={COLORS.chalkMint} />
                      <Text style={[styles.precheckTitle, { fontSize: z(14), color: COLORS.chalkMint }]}>Looks good!</Text>
                    </View>
                    <Text style={[styles.precheckText, { fontSize: z(12), lineHeight: z(17) }]}>Submit it, or retake if you want a better photo.</Text>
                  </>
                ) : (
                  <>
                    <View style={[styles.rowC, { gap: 6 }]}>
                      <Ionicons name="alert-circle" size={z(18)} color={COLORS.goldLight} />
                      <Text style={[styles.precheckTitle, { fontSize: z(14), color: COLORS.goldLight }]}>Not sure about this one</Text>
                    </View>
                    <Text style={[styles.precheckText, { fontSize: z(12), lineHeight: z(17) }]}>
                      Compare with the sample table setting, then retake it. Or submit and your teacher will check it.
                    </Text>
                  </>
                )}
              </View>
            ) : null}

            <View style={[styles.rowC, { gap: z(10), marginTop: z(14), flexWrap: 'wrap' }]}>
              <PressableScale
                onPress={openCamera}
                disabled={isSubmitting}
                style={[styles.btn, photoUri ? styles.btnOutline : styles.btnGold, { minHeight: Math.max(44, z(48)), paddingHorizontal: z(22) }]}
                accessibilityRole="button"
              >
                <Ionicons name="camera" size={z(17)} color={photoUri ? COLORS.chalk : COLORS.ink} />
                <Text style={[styles.btnText, { fontSize: z(15), color: photoUri ? COLORS.chalk : COLORS.ink }]}>{photoUri ? 'Retake' : 'Take a photo'}</Text>
              </PressableScale>
              {/* Cancel: throw the photo away and go back to the start (nothing is sent) */}
              {photoUri ? (
                <TouchableOpacity
                  onPress={clearPhoto}
                  disabled={isSubmitting}
                  style={[styles.cancel, { minHeight: 44 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel and remove this photo"
                >
                  <Text style={[styles.cancelText, { fontSize: z(14) }, isSubmitting && { opacity: 0.4 }]}>Cancel</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {(progress.quest_reference_setups?.length ?? 0) > 0 ? (
              <View style={{ marginTop: z(12) }}>
                <ReferenceButton k={k * 0.85} onPress={() => setRefOpen(true)} />
              </View>
            ) : null}
          </View>

          <Text style={[styles.boardBody, { fontSize: z(13), lineHeight: z(19), marginTop: z(14), color: COLORS.chalkMuted }]}>
            Kitchen AI checks your photo in a few seconds, then your teacher reviews it.
          </Text>
          <PressableScale
            onPress={handleSubmit}
            disabled={!photoUri || isSubmitting}
            scaleTo={!photoUri || isSubmitting ? 1 : 0.97}
            containerStyle={{ alignSelf: 'stretch' }}
            style={[styles.btn, photoUri && !isSubmitting ? styles.btnRed : styles.btnOff, { minHeight: Math.max(48, z(50)), marginTop: z(10) }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !photoUri || isSubmitting }}
          >
            {isSubmitting ? (
              <ActivityIndicator color={COLORS.paper} />
            ) : (
              <Text style={[styles.btnText, { fontSize: z(16), color: photoUri ? COLORS.paper : COLORS.chalkMuted }]}>Submit for AI check</Text>
            )}
          </PressableScale>
          {isSubmitting && stage ? <Text style={[styles.stage, { fontSize: z(12) }]}>{stage}</Text> : null}
        </>
      )}

      {error ? <Text style={[styles.errorText, { fontSize: z(13) }]}>{error}</Text> : null}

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

const shadow = (o: number, r: number, y: number, e: number) =>
  Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: o, shadowRadius: r, shadowOffset: { width: 0, height: y } },
    default: { elevation: e },
  }) as object;

const styles = StyleSheet.create({
  board: {
    backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, borderRadius: 8, alignItems: 'center',
    ...shadow(0.5, 14, 10, 10),
  },
  rowC: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  kicker: { fontFamily: FONT.heavy, letterSpacing: 1.6, textAlign: 'center', includeFontPadding: false, marginTop: 4 },
  title: { fontFamily: FONT.chalk, color: COLORS.goldLight, textAlign: 'center', includeFontPadding: false, marginTop: 2 },
  boardBody: { fontFamily: FONT.body, color: '#E8E0CC', textAlign: 'center' },

  note: {
    alignSelf: 'stretch', backgroundColor: '#FFF6D8', borderLeftWidth: 3, borderLeftColor: '#D9776B', overflow: 'hidden',
    transform: [{ rotate: '-0.8deg' }],
  },
  noteLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: 'rgba(63,110,154,0.22)' },
  noteHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  noteKicker: { fontFamily: FONT.heavy, letterSpacing: 1.3, color: COLORS.blue, flexShrink: 1 },
  noteHand: { fontFamily: FONT.chalk, color: COLORS.ink },
  noteBody: { fontFamily: FONT.body, color: COLORS.body },

  slip: { alignSelf: 'stretch', backgroundColor: COLORS.paper, borderRadius: 6 },
  slipKicker: { fontFamily: FONT.heavy, letterSpacing: 1.3, color: COLORS.redLabel },
  slipResult: { fontFamily: FONT.display },
  slipBody: { fontFamily: FONT.body, color: COLORS.body, marginTop: 4 },

  photoFrame: { alignSelf: 'center', width: '86%', backgroundColor: '#FFFDF7', ...shadow(0.45, 8, 6, 7) },
  resultPhoto: { width: '100%', aspectRatio: 4 / 3, backgroundColor: COLORS.paperInset },
  photoCaptionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  photoCaption: { fontFamily: FONT.chalk, color: COLORS.muted, marginTop: 2 },

  waitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, borderWidth: 2, borderStyle: 'dashed', borderColor: COLORS.chalkMuted },

  grid: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'stretch', justifyContent: 'center' },
  polaroid: { backgroundColor: '#FFFDF7', ...shadow(0.4, 6, 4, 5) },
  avatar: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: FONT.display, color: COLORS.paper },
  polaroidName: { fontFamily: FONT.chalk, color: COLORS.ink, marginTop: 2 },

  dashed: { alignSelf: 'stretch', alignItems: 'center', borderWidth: 2, borderStyle: 'dashed', borderColor: COLORS.chalkMuted, borderRadius: 10 },
  precheck: { alignSelf: 'stretch', borderRadius: 8, borderWidth: 2, borderColor: COLORS.chalkMuted, backgroundColor: 'rgba(0,0,0,0.18)' },
  precheckTitle: { fontFamily: FONT.heavy, color: COLORS.chalk },
  precheckText: { fontFamily: FONT.body, color: '#E8E0CC', textAlign: 'center', marginTop: 4 },

  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 16 },
  btnText: { fontFamily: FONT.heavy, includeFontPadding: false, textAlign: 'center' },
  btnGold: { backgroundColor: COLORS.goldLight, borderBottomWidth: 4, borderBottomColor: '#A9782A' },
  btnRed: { backgroundColor: COLORS.red, borderBottomWidth: 4, borderBottomColor: COLORS.redShadow },
  btnOff: { backgroundColor: '#5A665E' },
  btnOutline: { borderWidth: 2, borderColor: COLORS.chalkMuted, borderRadius: 999 },
  cancel: { justifyContent: 'center', paddingHorizontal: 12 },
  cancelText: { fontFamily: FONT.bold, color: COLORS.chalkMuted, textDecorationLine: 'underline' },
  stage: { fontFamily: FONT.bold, color: COLORS.chalkMuted, marginTop: 8, textAlign: 'center' },

  zoomOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  zoomImage: { width: '100%', height: '85%' },
  zoomClose: { position: 'absolute', top: 48, right: 20, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },

  errorText: { fontFamily: FONT.bold, color: COLORS.chalkPink, marginTop: 12, textAlign: 'center' },
});