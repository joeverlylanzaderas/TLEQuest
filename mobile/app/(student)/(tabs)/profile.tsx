// mobile/app/(student)/(tabs)/profile.tsx
// Student profile in the café style (Profile v2 canvas):
//   - sticky top bar: back button, "Profile", Edit
//   - name tag: photo in a red ring, TLEQUEST CREW, name, @username, class pill
//   - chalkboard with points + badges
//   - ACCOUNT (school, email, username, change password), MY CLASS (class & group, join another class)
//   - THEME (Café / School Blue), HELP (guided tour with Mateo, how it works, tips, terms)
//   - "Review the app" chalkboard with Mateo + TO DO / SENT stamp, Sign out
// Edit mode keeps the same fields and saving as before, restyled.
// Sizes scale with the phone width; all motion runs on the native driver.
import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View, Text, Image, TextInput, ScrollView, StyleSheet, ActivityIndicator, RefreshControl, Alert, Modal,
  Animated, Pressable, useWindowDimensions, Platform, KeyboardAvoidingView, Keyboard,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Defs, LinearGradient, Stop, Rect, Pattern, Line } from 'react-native-svg';

import { useAuth } from '../../../src/context/AuthContext';
import { useToast } from '../../../src/components/Toast';
import { shrinkAvatar } from '../../../src/utils/shrinkAvatar';
import { updateMyProfile } from '../../../src/api/accounts';
import { loadProfile, getCachedProfile, setCachedProfile, peekSavedProfile } from '../../../src/utils/profileStore';
import { getMyRewards, getMyRewardSummary } from '../../../src/api/rewards';
import { getMyReview } from '../../../src/api/feedback';
import { FullUser, ProfileUpdatePayload } from '../../../src/types/accounts';
import { StudentReward } from '../../../src/types/rewards';
import { thumbUrl } from '../../../src/utils/media';
import ConfirmModal from '../../../src/components/ConfirmModal';
import { useReviewBeforeSignOut } from '../../../src/components/ReviewAppRow';
import AvatarCropModal from '../../../src/components/AvatarCropModal';
import HowItWorks from '../../../src/components/HowItWorks';
import { useCoach } from '../../../src/components/CoachTour';
import { LegalModal } from '../../../src/components/LegalDocs';
import { FadeIn, PressableScale, CountUp, Pop } from '../../../src/components/Motion';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import BlockLoader from '../../../src/components/BlockLoader';
import CafeLoader, { CAFE_BG } from '../../../src/components/CafeLoader';
import { activeTheme, saveTheme, ThemeKey, COLORS, FONT } from '../../../src/theme/theme';
import { reloadApp } from '../../../src/theme/reload';
import { useClassScope } from '../../../src/utils/selectedClass';

const MATEO_HELLO = require('../../../assets/images/mateo/mateo-waving.png');
const MATEO_POINT = require('../../../assets/images/mateo/mateo-pointing.png');
const ratioOf = (src: any, fallback: number) => {
  const a = Image.resolveAssetSource(src);
  return a && a.width ? a.height / a.width : fallback;
};
const MATEO_HELLO_RATIO = ratioOf(MATEO_HELLO, 420 / 307); // height / width
const MATEO_POINT_RATIO = ratioOf(MATEO_POINT, 420 / 338);
const MAX_CONTENT_W = 560;

const THEMES: { key: ThemeKey; name: string; bar: string; page: string; btn: string; btnText: string }[] = [
  { key: 'default', name: 'Default', bar: '#3A2418', page: '#FBF3E2', btn: '#B8322A', btnText: '#FBF3E2' },
  { key: 'school', name: 'School Blue', bar: '#1E4D8F', page: '#FAF6E8', btn: '#18303D', btnText: '#F2B84B' },
];

interface EditableFields {
  first_name: string;
  middle_name: string;
  last_name: string;
  email: string;
  school: string;
  grade_level: string;
  section: string;
}

const EMPTY_FIELDS: EditableFields = {
  first_name: '', middle_name: '', last_name: '', email: '', school: '', grade_level: '', section: '',
};

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const shadow = (o: number, r: number, y: number, e: number) =>
  Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: o, shadowRadius: r, shadowOffset: { width: 0, height: y } },
    default: { elevation: e },
  }) as object;

// ---------------------------------------------------------------- small pieces
function Kicker({ children, size }: { children: React.ReactNode; size: number }) {
  return <Text style={[styles.kicker, { fontSize: size }]}>{children}</Text>;
}

function Row({
  icon, label, sub, onPress, last, k, right, iconNode,
}: {
  icon?: IconName; label: string; sub?: string; onPress: () => void; last?: boolean; k: number; right?: React.ReactNode; iconNode?: React.ReactNode;
}) {
  const s = (v: number) => Math.round(v * k);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
      style={({ pressed }) => [styles.row, { minHeight: Math.max(52, s(56)), gap: s(12) }, !last && styles.rowLine, pressed && { opacity: 0.6 }]}
    >
      {iconNode ?? (
        <View style={{ width: s(36), alignItems: 'center' }}>
          <Ionicons name={icon!} size={s(21)} color={COLORS.muted} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowLabel, { fontSize: s(15) }]} numberOfLines={1}>{label}</Text>
        {sub ? <Text style={[styles.rowSub, { fontSize: s(13) }]} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {right ?? <Ionicons name="chevron-forward" size={s(17)} color={COLORS.faint} />}
    </Pressable>
  );
}

function Card({ children, k, pin, style }: { children: React.ReactNode; k: number; pin?: boolean; style?: any }) {
  const s = (v: number) => Math.round(v * k);
  return (
    <View style={[styles.card, { paddingHorizontal: s(14), paddingTop: s(14), paddingBottom: s(4) }, style]}>
      {pin ? <View style={[styles.pin, { width: s(16), height: s(16), borderRadius: s(8) }]} /> : null}
      {children}
    </View>
  );
}

/** Mateo waving in a round frame: the picture fills the circle width, top part shown (like the canvas). */
function MateoFace({ size }: { size: number }) {
  const w = size;
  const h = size * (MATEO_HELLO_RATIO);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: COLORS.goldLight }}>
      <Image source={MATEO_HELLO} style={{ position: 'absolute', left: 0, top: -(h - size) * 0.08, width: w, height: h }} />
    </View>
  );
}

// ---------------------------------------------------------------- screen
export default function StudentProfile() {
  const { signOutAfterReviewPrompt, reviewPrompt } = useReviewBeforeSignOut('student');
  const [showSignOut, setShowSignOut] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const coach = useCoach();
  const scope = useClassScope();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.22));
  const s = (v: number) => Math.round(v * k);
  const pad = s(16);

  const [profile, setProfile] = useState<FullUser | null>(getCachedProfile());
  const [rewards, setRewards] = useState<StudentReward[]>([]);
  const [summary, setSummary] = useState<{ points: number; badges: number } | null>(null);
  const [reviewSent, setReviewSent] = useState<boolean | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [fields, setFields] = useState<EditableFields>(EMPTY_FIELDS);
  const [initialFields, setInitialFields] = useState<EditableFields>(EMPTY_FIELDS);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof EditableFields, string>>>({});
  const [pendingImage, setPendingImage] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);

  const [helpOpen, setHelpOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [tipsReset, setTipsReset] = useState(false);
  const [theme, setTheme] = useState<ThemeKey>(activeTheme);
  const [applying, setApplying] = useState<ThemeKey | null>(null);
  const [headerH, setHeaderH] = useState(insets.top + s(60));

  // Edit mode: keep the field you are typing in above the keyboard (Android runs edge-to-edge,
  // so the window is not resized for the keyboard: we scroll the field into view ourselves)
  const editScrollRef = useRef<ScrollView>(null);
  const editOffset = useRef(0);
  const focusedInput = useRef<TextInput | null>(null);
  const keyboardTop = useRef<number | null>(null);
  const revealFocused = useCallback(() => {
    const input = focusedInput.current;
    const kbTop = keyboardTop.current;
    if (!input || kbTop == null) return;
    input.measureInWindow((_x, y, _w, h) => {
      const overlap = y + h + 24 - kbTop;
      if (overlap > 0) editScrollRef.current?.scrollTo({ y: editOffset.current + overlap, animated: true });
    });
  }, []);
  useEffect(() => {
    if (!isEditing) return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      keyboardTop.current = e.endCoordinates.screenY;
      setTimeout(revealFocused, Platform.OS === 'ios' ? 280 : 60);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => { keyboardTop.current = null; });
    return () => { show.remove(); hide.remove(); };
  }, [isEditing, revealFocused]);
  const onFieldFocus = useCallback((input: TextInput | null) => {
    focusedInput.current = input;
    setTimeout(revealFocused, 60); // keyboard already open: moving to another field
  }, [revealFocused]);

  async function loadData() {
    setError('');
    try {
      // each part shows up as soon as it arrives (the profile does not wait for the rewards)
      const rewardsPart = Promise.all([
        getMyRewards().then(setRewards),
        getMyRewardSummary()
          .then((x) => setSummary(x ? { points: x.total_points, badges: x.total_badges } : null))
          .catch(() => {}),
        getMyReview().then((r) => setReviewSent(r.submitted)).catch(() => {}),
      ]);
      const profileData = await loadProfile();
      setProfile(profileData);
      await rewardsPart;
    } catch {
      if (!getCachedProfile()) setError('Could not load your profile. Pull down to try again.');
    }
  }

  // Cold start: show the copy saved on the phone right away
  useEffect(() => {
    if (profile) return;
    peekSavedProfile().then((p) => { if (p) setProfile((cur) => cur ?? p); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Refetch when the tab gains focus, but never overwrite the form while editing
  const editingRef = useRef(false);
  editingRef.current = isEditing;
  useFocusEffect(
    useCallback(() => {
      if (!editingRef.current) loadData();
    }, []), // eslint-disable-line react-hooks/exhaustive-deps
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadData();
    setIsRefreshing(false);
  }

  const isDirty =
    pendingImage !== null || (Object.keys(fields) as (keyof EditableFields)[]).some((key) => fields[key] !== initialFields[key]);

  function startEditing() {
    if (!profile) return;
    const p = profile.profile;
    const seed: EditableFields = {
      first_name: p.first_name ?? '',
      middle_name: p.middle_name ?? '',
      last_name: p.last_name ?? '',
      email: p.email ?? '',
      school: p.school ?? '',
      grade_level: p.grade_level ?? '',
      section: p.section ?? '',
    };
    setFields(seed);
    setInitialFields(seed);
    setFieldErrors({});
    setPendingImage(null);
    setIsEditing(true);
  }

  function closeEditing() {
    setPendingImage(null);
    setFieldErrors({});
    setIsEditing(false);
  }

  function cancelEditing() {
    if (!isDirty) return closeEditing();
    Alert.alert('Discard changes?', 'Your edits have not been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: closeEditing },
    ]);
  }

  function updateField(key: keyof EditableFields, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  async function handlePickPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Please allow photo library access to change your profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
    if (result.canceled || !result.assets?.[0]) return;
    setCropSource(result.assets[0].uri); // our own crop screen opens next
  }

  async function handleCropped(croppedUri: string) {
    setCropSource(null);
    const small = await shrinkAvatar(croppedUri);
    setPendingImage({ uri: small.uri, name: `profile_picture.${small.ext}`, type: small.type });
  }

  function validate(): boolean {
    const errs: Partial<Record<keyof EditableFields, string>> = {};
    if (!fields.first_name.trim()) errs.first_name = 'First name is required.';
    if (!fields.last_name.trim()) errs.last_name = 'Last name is required.';
    const email = fields.email.trim();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) errs.email = 'Enter a valid email address.';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSave() {
    if (!validate()) return;
    setIsSaving(true);
    try {
      const payload: ProfileUpdatePayload = {
        first_name: fields.first_name.trim(),
        middle_name: fields.middle_name.trim(),
        last_name: fields.last_name.trim(),
        email: fields.email.trim(),
        school: fields.school.trim(),
        grade_level: fields.grade_level.trim(),
        section: fields.section.trim(),
      };
      if (pendingImage) payload.profile_picture = pendingImage;
      const updated = await updateMyProfile(payload);
      setCachedProfile(updated);
      setProfile(updated);
      closeEditing();
      toast.success('Profile updated');
    } catch (e: any) {
      const data = e?.response?.data;
      if (data?.email?.[0]) setFieldErrors((prev) => ({ ...prev, email: data.email[0] }));
      toast.error(data?.email?.[0] || data?.detail || 'Could not save changes. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }

  async function chooseTheme(key: ThemeKey) {
    if (key === theme || applying) return;
    setTheme(key);
    setApplying(key);
    await saveTheme(key);
    setTimeout(() => { reloadApp(); }, 450); // let the cover paint before the app restarts
  }

  // sticky bar backdrop + photo parallax
  const scrollY = useRef(new Animated.Value(0)).current;
  const backdrop = scrollY.interpolate({ inputRange: [0, s(40)], outputRange: [0, 1], extrapolate: 'clamp' });
  const photoH = s(760);
  const photoShift = scrollY.interpolate({ inputRange: [-200, 0, photoH], outputRange: [-100, 0, photoH * 0.35], extrapolate: 'clamp' });

  // ---- totals ----
  const totalPoints = summary ? summary.points : rewards.reduce((sum, r) => sum + (r.points_awarded || 0), 0);
  const badgeTotal = summary ? summary.badges : rewards.filter((r) => r.reward_detail.reward_type === 'badge').length;

  const background = (
    <Svg width={winW} height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="pfPlanks" width={s(64)} height={10} patternUnits="userSpaceOnUse">
          <Line x1="1" y1="0" x2="1" y2="10" stroke="rgba(0,0,0,0.18)" strokeWidth={2} />
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width={winW} height="100%" fill={COLORS.woodFloor} />
      <Rect x="0" y="0" width={winW} height="100%" fill="url(#pfPlanks)" />
    </Svg>
  );

  const photo = (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: winW, height: photoH, transform: [{ translateY: photoShift }] }}>
      <Image source={CAFE_BG} resizeMode="cover" style={{ width: winW, height: photoH }} fadeDuration={0} />
      <Svg width={winW} height={photoH} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="pfDim" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#24160E" stopOpacity="0.45" />
            <Stop offset="0.55" stopColor="#24160E" stopOpacity="0.7" />
            <Stop offset="1" stopColor={COLORS.woodFloor} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={winW} height={photoH} fill="url(#pfDim)" />
      </Svg>
    </Animated.View>
  );

  if (!profile) {
    if (!error) return <CafeLoader />;
    return (
      <View style={[styles.screen, { alignItems: 'center', justifyContent: 'center', padding: s(24) }]}>
        {background}
        <View style={[styles.card, { padding: s(20), alignItems: 'center', gap: s(12), width: contentW - pad * 2 }]}>
          <Ionicons name="cloud-offline-outline" size={s(36)} color={COLORS.muted} />
          <Text style={[styles.body, { fontSize: s(15), textAlign: 'center' }]}>{error}</Text>
          <PressableScale onPress={handleRefresh} style={[styles.btn, styles.btnRed, { minHeight: s(48), paddingHorizontal: s(22) }]}>
            <Text style={[styles.btnText, { fontSize: s(15), color: COLORS.paper }]}>Try again</Text>
          </PressableScale>
        </View>
      </View>
    );
  }

  const p = profile.profile;
  const fullName = [p.first_name, p.last_name].filter(Boolean).join(' ') || profile.username;
  const initials = ([p.first_name, p.last_name].filter(Boolean).map((x) => x!.trim()[0]).join('') || profile.username.slice(0, 2)).toUpperCase();
  // the class the student is in right now (the one picked on Home); the profile's own grade/section only if no class yet
  const cls = scope.classes.find((c) => c.id === scope.selectedId) || null;
  const classLine = cls
    ? (cls.section && !cls.class_name.toLowerCase().includes(cls.section.toLowerCase())
      ? `${cls.class_name} · ${cls.section}`
      : cls.class_name)
    : [p.grade_level, p.section].filter(Boolean).join(' · ');
  const avatarUrl = pendingImage?.uri || thumbUrl(p.profile_picture, 200);

  const AV = s(116);
  const avatar = (
    <View style={[styles.avatarOuter, { width: AV, height: AV, borderRadius: AV / 2, padding: s(5) }]}>
      <View style={[styles.avatarInner, { borderWidth: s(4) }]}>
        {avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={StyleSheet.absoluteFill} />
        ) : (
          <Text style={[styles.initials, { fontSize: s(38) }]}>{initials}</Text>
        )}
      </View>
      {isEditing ? (
        <View style={[styles.camBadge, { width: s(34), height: s(34), borderRadius: s(17) }]}>
          <Ionicons name="camera" size={s(16)} color={COLORS.paper} />
        </View>
      ) : null}
    </View>
  );

  const topBar = (left: React.ReactNode, title: string, right: React.ReactNode, showBackdrop: boolean) => (
    <View style={[styles.topBar, { paddingTop: insets.top + s(8), paddingBottom: s(10) }]} onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}>
      {showBackdrop ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.topBarBackdrop, { opacity: backdrop }]} /> : null}
      <View style={[styles.rowC, { width: contentW, paddingHorizontal: pad, gap: s(12) }]}>
        {left}
        <Text style={[styles.title, { fontSize: s(26) }]} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        {right}
      </View>
    </View>
  );

  // =========================================================================
  // EDIT MODE
  // =========================================================================
  if (isEditing) {
    return (
      <View style={styles.screen}>
        {background}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView
            ref={editScrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={{ alignItems: 'center', paddingTop: headerH + s(10), paddingBottom: NAV_CLEARANCE + s(120) }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            scrollEventThrottle={16}
            onScroll={(e) => { editOffset.current = e.nativeEvent.contentOffset.y; }}
            showsVerticalScrollIndicator={false}
          >
            {photo}
            <View style={{ width: contentW, paddingHorizontal: pad, gap: s(16) }}>
              <View style={{ alignItems: 'center', gap: s(8) }}>
                <Pressable onPress={handlePickPhoto} accessibilityRole="button" accessibilityLabel="Change photo">{avatar}</Pressable>
                <Pressable onPress={handlePickPhoto} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text style={[styles.link, { fontSize: s(15) }]}>{pendingImage ? 'Choose a different photo' : 'Change photo'}</Text>
                </Pressable>
              </View>

              <Card k={k} pin>
                <Kicker size={s(12)}>PERSONAL</Kicker>
                <Field k={k} onFocused={onFieldFocus} label="First name" value={fields.first_name} onChangeText={(v) => updateField('first_name', v)} error={fieldErrors.first_name} />
                <Field k={k} onFocused={onFieldFocus} label="Middle name" value={fields.middle_name} onChangeText={(v) => updateField('middle_name', v)} optional />
                <Field k={k} onFocused={onFieldFocus} label="Last name" value={fields.last_name} onChangeText={(v) => updateField('last_name', v)} error={fieldErrors.last_name} />
              </Card>

              <Card k={k}>
                <Kicker size={s(12)}>CONTACT</Kicker>
                <Field
                  k={k} onFocused={onFieldFocus} label="Email" value={fields.email} onChangeText={(v) => updateField('email', v)} error={fieldErrors.email}
                  keyboardType="email-address" autoCapitalize="none" optional
                />
              </Card>

              <Card k={k}>
                <Kicker size={s(12)}>SCHOOL</Kicker>
                <Field k={k} onFocused={onFieldFocus} label="School" value={fields.school} onChangeText={(v) => updateField('school', v)} optional />
                <View style={{ flexDirection: 'row', gap: s(10) }}>
                  <View style={{ flex: 1 }}>
                    <Field k={k} onFocused={onFieldFocus} label="Grade level" value={fields.grade_level} onChangeText={(v) => updateField('grade_level', v)} optional />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field k={k} onFocused={onFieldFocus} label="Section" value={fields.section} onChangeText={(v) => updateField('section', v)} optional />
                  </View>
                </View>
              </Card>

              <View style={[styles.rowC, { gap: s(8), paddingHorizontal: s(4) }]}>
                <Ionicons name="lock-closed" size={s(14)} color={COLORS.chalkMuted} />
                <Text style={[styles.lockedText, { fontSize: s(13), lineHeight: s(18) }]}>
                  Your username (@{profile.username}) can only be changed by your teacher or admin.
                </Text>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>

        <View style={styles.topBarWrap} pointerEvents="box-none">
          {topBar(
            <PressableScale
              onPress={cancelEditing}
              disabled={isSaving}
              style={[styles.pill, { minHeight: 44, paddingHorizontal: s(14) }]}
              accessibilityRole="button"
            >
              <Text style={[styles.pillText, { fontSize: s(14) }]}>Cancel</Text>
            </PressableScale>,
            'Edit profile',
            <PressableScale
              onPress={handleSave}
              disabled={!isDirty || isSaving}
              style={[styles.btn, styles.btnRed, { minHeight: 44, paddingHorizontal: s(18) }, (!isDirty || isSaving) && { opacity: 0.5 }]}
              accessibilityRole="button"
              accessibilityState={{ disabled: !isDirty || isSaving }}
            >
              {isSaving ? <ActivityIndicator size="small" color={COLORS.paper} /> : <Text style={[styles.btnText, { fontSize: s(15), color: COLORS.paper }]}>Save</Text>}
            </PressableScale>,
            false,
          )}
        </View>
        <AvatarCropModal visible={cropSource !== null} uri={cropSource} onCancel={() => setCropSource(null)} onDone={handleCropped} />
      </View>
    );
  }

  // =========================================================================
  // VIEW MODE
  // =========================================================================
  const applyingOption = THEMES.find((t) => t.key === applying) || null;
  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/(student)/(tabs)/home' as any));

  return (
    <View style={styles.screen}>
      {background}
      <Animated.ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ alignItems: 'center', paddingTop: headerH + s(52), paddingBottom: NAV_CLEARANCE + s(16) }}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} progressViewOffset={headerH} />}
      >
        {photo}
        <View style={{ width: contentW, paddingHorizontal: pad, gap: s(18) }}>
          {/* name tag */}
          <FadeIn distance={10}>
            <View style={[styles.nameTag, { paddingTop: AV * 0.6 + s(10), paddingBottom: s(18), paddingHorizontal: s(16) }]}>
              <View style={{ position: 'absolute', top: -AV * 0.42, alignSelf: 'center' }}>{avatar}</View>
              <Text style={[styles.kicker, { fontSize: s(11), letterSpacing: 1.6, textAlign: 'center' }]}>TLEQUEST CREW</Text>
              <Text style={[styles.name, { fontSize: s(28), lineHeight: s(32), marginTop: s(4) }]} numberOfLines={2}>{fullName}</Text>
              <Text style={[styles.handle, { fontSize: s(22), lineHeight: s(26) }]} numberOfLines={1}>@{profile.username}</Text>
              {classLine ? (
                <View style={[styles.classPill, { marginTop: s(10), paddingHorizontal: s(12), paddingVertical: s(5) }]}>
                  <Ionicons name="school" size={s(14)} color={COLORS.goldLight} />
                  <Text style={[styles.classPillText, { fontSize: s(13) }]} numberOfLines={1}>{classLine}</Text>
                </View>
              ) : null}
            </View>
          </FadeIn>

          {/* points + badges */}
          <FadeIn delay={90}>
            <View style={[styles.board, { borderWidth: s(7) }]}>
              {[
                { key: 'pts', value: totalPoints, label: 'POINTS', icon: 'star' as IconName, color: COLORS.goldLight },
                { key: 'bdg', value: badgeTotal, label: 'BADGES', icon: 'ribbon-outline' as IconName, color: COLORS.chalkMint },
              ].map((x, i) => (
                <View
                  key={x.key}
                  accessible
                  accessibilityLabel={`${x.value} ${x.label.toLowerCase()}`}
                  style={[styles.stat, { minHeight: s(96) }, i === 0 && styles.statLine]}
                >
                  <View style={[styles.rowC, { gap: s(8) }]}>
                    <Pop delay={350 + i * 120}><Ionicons name={x.icon} size={s(24)} color={x.color} /></Pop>
                    <CountUp value={x.value} delay={300 + i * 120} style={[styles.statValue, { fontSize: s(48), lineHeight: s(54), color: x.color }]} />
                  </View>
                  <Text style={[styles.statLabel, { fontSize: s(12) }]}>{x.label}</Text>
                </View>
              ))}
            </View>
          </FadeIn>

          {/* account */}
          <FadeIn delay={150}>
            <Card k={k} pin>
              <Kicker size={s(12)}>ACCOUNT</Kicker>
              {[
                ['School', p.school || '', 'Not added'],
                ['Email', p.email || '', 'Not added'],
                ['Username', profile.username, ''],
              ].map(([label, value, empty]) => (
                <View key={label} style={[styles.info, { minHeight: s(46), gap: s(12) }]}>
                  <Text style={[styles.infoLabel, { fontSize: s(14) }]}>{label}</Text>
                  <Text style={[styles.infoValue, { fontSize: s(15) }, !value && { color: COLORS.faint }]} numberOfLines={1}>{value || empty}</Text>
                </View>
              ))}
              <Row
                k={k} icon="key-outline" label="Change password" last
                onPress={() => router.push({ pathname: '/change-password', params: { from: '/(student)/(tabs)/profile' } } as any)}
              />
            </Card>
          </FadeIn>

          {/* class */}
          <FadeIn delay={200}>
            <Card k={k}>
              <Kicker size={s(12)}>MY CLASS</Kicker>
              <Row
                k={k} label="My class and group" sub={classLine || undefined}
                iconNode={(
                  <View style={[styles.iconDot, { width: s(36), height: s(36), borderRadius: s(18), backgroundColor: COLORS.green }]}>
                    <Ionicons name="people" size={s(18)} color={COLORS.paper} />
                  </View>
                )}
                onPress={() => router.push('/(student)/class-group' as any)}
              />
              <Row
                k={k} label="Join another class" last
                iconNode={(
                  <View style={[styles.iconDot, styles.iconDash, { width: s(36), height: s(36), borderRadius: s(18) }]}>
                    <Ionicons name="add" size={s(20)} color={COLORS.red} />
                  </View>
                )}
                onPress={() => router.push('/(student)/join-class' as any)}
              />
            </Card>
          </FadeIn>

          {/* theme */}
          <FadeIn delay={240}>
            <Card k={k} style={{ paddingBottom: s(14) }}>
              <Kicker size={s(12)}>THEME</Kicker>
              <View style={{ flexDirection: 'row', gap: s(12), marginTop: s(8) }} accessibilityRole="radiogroup">
                {THEMES.map((t) => {
                  const on = theme === t.key;
                  return (
                    <PressableScale
                      key={t.key}
                      onPress={() => chooseTheme(t.key)}
                      containerStyle={{ flex: 1 }}
                      style={[styles.themeCard, on ? styles.themeOn : styles.themeOff, { padding: s(8) }]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`${t.name} theme`}
                    >
                      <View style={[styles.themePreview, { height: s(72), backgroundColor: t.page }]}>
                        <View style={{ height: s(22), backgroundColor: t.bar }} />
                        <View style={[styles.themeBtn, { backgroundColor: t.btn, left: s(10), bottom: s(10) }]}>
                          <Text style={[styles.themeBtnText, { color: t.btnText, fontSize: s(11) }]}>Button</Text>
                        </View>
                      </View>
                      <View style={[styles.rowC, { justifyContent: 'center', gap: 6, marginTop: s(8) }]}>
                        {on ? <Pop><Ionicons name="checkmark-circle" size={s(17)} color={COLORS.greenBright} /></Pop> : null}
                        <Text style={[styles.themeName, { fontSize: s(14) }]} numberOfLines={1}>{t.name}</Text>
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            </Card>
          </FadeIn>

          {/* help */}
          <FadeIn delay={280}>
            <Card k={k}>
              <Kicker size={s(12)}>HELP</Kicker>
              {coach ? (
                <Row
                  k={k} label="Guided tour" sub="Walk around the app with Mateo"
                  iconNode={<MateoFace size={s(44)} />}
                  onPress={() => coach.start(coach.mainTourId)}
                />
              ) : null}
              <Row k={k} icon="help-circle-outline" label="How it works" onPress={() => setHelpOpen(true)} />
              {coach ? (
                <Row
                  k={k} icon="bulb-outline" label={tipsReset ? 'Tips will show again' : 'Show tips again'}
                  right={tipsReset ? <Pop><Ionicons name="checkmark-circle" size={s(18)} color={COLORS.greenBright} /></Pop> : undefined}
                  onPress={async () => { await coach.resetTips(); setTipsReset(true); }}
                />
              ) : null}
              <Row k={k} icon="shield-checkmark-outline" label="Terms & Privacy Policy" last onPress={() => setLegalOpen(true)} />
            </Card>
          </FadeIn>

          {/* review the app */}
          <FadeIn delay={320}>
            <PressableScale
              onPress={() => router.push('/(student)/review' as any)}
              scaleTo={0.97}
              style={[styles.review, { borderWidth: s(6), paddingRight: s(14), paddingLeft: s(8), paddingVertical: s(12), gap: s(12) }]}
              accessibilityRole="button"
              accessibilityLabel={`Review the app. ${reviewSent ? 'Sent' : 'To do'}`}
            >
              {/* Mateo, head and shoulders (top of the picture), like the canvas */}
              <View style={{ width: s(76), height: s(84), overflow: 'hidden' }}>
                <Image
                  source={MATEO_POINT}
                  style={{ position: 'absolute', left: 0, top: -(s(76) * MATEO_POINT_RATIO - s(84)) * 0.06, width: s(76), height: s(76) * MATEO_POINT_RATIO }}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.reviewTitle, { fontSize: s(30), lineHeight: s(32) }]} numberOfLines={1} adjustsFontSizeToFit>Review the app</Text>
                <Text style={[styles.reviewSub, { fontSize: s(13), lineHeight: s(18), marginTop: s(4) }]}>Rate TLEQuest and answer the questionnaire.</Text>
              </View>
              {reviewSent !== null ? (
                <View style={[styles.stamp, { borderColor: reviewSent ? COLORS.greenText : COLORS.red }]}>
                  <Text style={[styles.stampText, { fontSize: s(11), color: reviewSent ? COLORS.greenText : COLORS.red }]}>{reviewSent ? 'SENT' : 'TO DO'}</Text>
                </View>
              ) : null}
            </PressableScale>
          </FadeIn>

          {/* sign out */}
          <FadeIn delay={360}>
            <PressableScale
              onPress={() => setShowSignOut(true)}
              style={[styles.btn, styles.signOut, { minHeight: Math.max(48, s(52)) }]}
              accessibilityRole="button"
            >
              <Ionicons name="log-out-outline" size={s(19)} color={COLORS.chalkPink} />
              <Text style={[styles.btnText, { fontSize: s(16), color: COLORS.chalkPink }]}>Sign out</Text>
            </PressableScale>
          </FadeIn>
        </View>
      </Animated.ScrollView>

      {/* sticky top bar */}
      <View style={styles.topBarWrap} pointerEvents="box-none">
        {topBar(
          <PressableScale
            onPress={goBack}
            scaleTo={0.9}
            style={[styles.backBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)), borderRadius: Math.max(22, s(22)) }]}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={s(22)} color={COLORS.ink} />
          </PressableScale>,
          'Profile',
          <PressableScale onPress={startEditing} style={[styles.pill, { minHeight: 44, paddingHorizontal: s(16) }]} accessibilityRole="button" accessibilityLabel="Edit profile">
            <Ionicons name="pencil" size={s(15)} color={COLORS.ink} />
            <Text style={[styles.pillText, { fontSize: s(14) }]}>Edit</Text>
          </PressableScale>,
          true,
        )}
      </View>

      <HowItWorks visible={helpOpen} role="student" onClose={() => setHelpOpen(false)} />
      <LegalModal visible={legalOpen} onClose={() => setLegalOpen(false)} />

      {/* While the app restarts to apply the theme, cover the screen with the NEW theme's colours */}
      <Modal visible={!!applyingOption} animationType="fade" transparent={false} statusBarTranslucent>
        {applyingOption ? (
          <View style={{ flex: 1, backgroundColor: applyingOption.page }}>
            <View style={{ height: 110, backgroundColor: applyingOption.bar }} />
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingBottom: 110 }}>
              <BlockLoader label={null} />
              <Text style={{ fontFamily: FONT.heavy, fontSize: 15, color: applyingOption.btn }}>Applying {applyingOption.name}…</Text>
            </View>
          </View>
        ) : null}
      </Modal>

      <ConfirmModal
        visible={showSignOut}
        title="Sign out?"
        message="You will need to log in again."
        onCancel={() => setShowSignOut(false)}
        onConfirm={() => {
          setShowSignOut(false);
          signOutAfterReviewPrompt();
        }}
      />
      {reviewPrompt}
    </View>
  );
}

// ---------------------------------------------------------------- edit field
function Field({
  label, value, onChangeText, error, keyboardType, autoCapitalize, optional, k, onFocused,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  error?: string;
  keyboardType?: 'default' | 'email-address';
  autoCapitalize?: 'none' | 'words' | 'sentences';
  optional?: boolean;
  k: number;
  /** Told which input got focus, so the screen can scroll it above the keyboard. */
  onFocused?: (input: TextInput | null) => void;
}) {
  const s = (v: number) => Math.round(v * k);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInput>(null);
  return (
    <View style={{ marginTop: s(10), marginBottom: s(4) }}>
      <Text style={[styles.fieldLabel, { fontSize: s(13), marginBottom: s(5) }]}>
        {label}
        {optional ? <Text style={styles.fieldOptional}>{'  optional'}</Text> : null}
      </Text>
      <TextInput
        style={[
          styles.fieldInput,
          { height: Math.max(48, s(48)), fontSize: s(15), paddingHorizontal: s(12) },
          focused && styles.fieldFocused,
          !!error && styles.fieldError,
        ]}
        value={value}
        onChangeText={onChangeText}
        ref={inputRef}
        onFocus={() => { setFocused(true); onFocused?.(inputRef.current); }}
        onBlur={() => setFocused(false)}
        placeholder={label}
        placeholderTextColor={COLORS.faint}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? 'words'}
        accessibilityLabel={label}
      />
      {error ? <Text style={[styles.fieldErrorText, { fontSize: s(12) }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.woodFloor },
  rowC: { flexDirection: 'row', alignItems: 'center' },

  topBarWrap: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 },
  topBar: { alignItems: 'center' },
  topBarBackdrop: { backgroundColor: 'rgba(58,36,24,0.94)', borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.25)' },
  backBtn: { backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', ...shadow(0.3, 4, 2, 4) },
  title: { flex: 1, fontFamily: FONT.display, color: COLORS.paper },
  pill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 999, backgroundColor: COLORS.paper,
    ...shadow(0.3, 4, 2, 4),
  },
  pillText: { fontFamily: FONT.heavy, color: COLORS.ink, includeFontPadding: false },

  // name tag
  nameTag: { backgroundColor: COLORS.paper, borderRadius: 6, alignItems: 'center', transform: [{ rotate: '-0.6deg' }], ...shadow(0.5, 14, 10, 10) },
  avatarOuter: { backgroundColor: '#FFFDF7', ...shadow(0.45, 10, 6, 8) },
  avatarInner: {
    flex: 1, borderRadius: 999, borderColor: COLORS.red, backgroundColor: COLORS.gold, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
  },
  initials: { fontFamily: FONT.display, color: COLORS.paper },
  camBadge: {
    position: 'absolute', right: 2, bottom: 4, backgroundColor: COLORS.ink, borderWidth: 3, borderColor: COLORS.paper,
    alignItems: 'center', justifyContent: 'center',
  },
  name: { fontFamily: FONT.display, color: COLORS.ink, textAlign: 'center' },
  handle: { fontFamily: FONT.chalk, color: COLORS.label, textAlign: 'center' },
  classPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, backgroundColor: COLORS.ink, maxWidth: '100%' },
  classPillText: { fontFamily: FONT.heavy, color: COLORS.goldLight, includeFontPadding: false, flexShrink: 1 },

  // chalkboard stats
  board: { flexDirection: 'row', backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, borderRadius: 8, padding: 6, ...shadow(0.5, 12, 8, 9) },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  statLine: { borderRightWidth: 2, borderStyle: 'dashed', borderRightColor: 'rgba(201,216,201,0.35)' },
  statValue: { fontFamily: FONT.chalk, includeFontPadding: false },
  statLabel: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.chalkMuted, marginTop: 2 },

  // cards
  card: { backgroundColor: COLORS.paper, borderRadius: 4, ...shadow(0.45, 10, 6, 7) },
  pin: {
    position: 'absolute', top: -8, left: 22, backgroundColor: COLORS.red, borderBottomWidth: 3, borderBottomColor: COLORS.redShadow, zIndex: 2,
  },
  kicker: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.redLabel, includeFontPadding: false },
  info: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 2, borderStyle: 'dashed', borderBottomColor: COLORS.divider },
  infoLabel: { fontFamily: FONT.bold, color: COLORS.muted },
  infoValue: { flexShrink: 1, fontFamily: FONT.heavy, color: COLORS.ink, textAlign: 'right' },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowLine: { borderBottomWidth: 2, borderStyle: 'dashed', borderBottomColor: COLORS.divider },
  rowLabel: { fontFamily: FONT.heavy, color: COLORS.ink },
  rowSub: { fontFamily: FONT.body, color: COLORS.muted },
  iconDot: { alignItems: 'center', justifyContent: 'center' },
  iconDash: { borderWidth: 2, borderStyle: 'dashed', borderColor: COLORS.red },
  body: { fontFamily: FONT.body, color: COLORS.body },

  // theme
  themeCard: { borderRadius: 8 },
  themeOn: { backgroundColor: '#FFFDF7', borderWidth: 3, borderColor: COLORS.greenBright },
  themeOff: { borderWidth: 2, borderStyle: 'dashed', borderColor: COLORS.dash },
  themePreview: { borderRadius: 6, overflow: 'hidden', ...shadow(0.2, 4, 2, 2) },
  themeBtn: { position: 'absolute', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  themeBtnText: { fontFamily: FONT.heavy, includeFontPadding: false },
  themeName: { fontFamily: FONT.heavy, color: COLORS.ink },

  // review
  review: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, borderRadius: 8,
    overflow: 'hidden', ...shadow(0.5, 12, 8, 9),
  },
  reviewTitle: { fontFamily: FONT.chalk, color: COLORS.goldLight, includeFontPadding: false },
  reviewSub: { fontFamily: FONT.body, color: '#E8E0CC' },
  stamp: { backgroundColor: '#FFFDF7', borderWidth: 2, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 1, transform: [{ rotate: '-6deg' }] },
  stampText: { fontFamily: FONT.heavy, letterSpacing: 1, includeFontPadding: false },

  // buttons
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10 },
  btnText: { fontFamily: FONT.heavy, includeFontPadding: false },
  btnRed: { backgroundColor: COLORS.red, borderBottomWidth: 4, borderBottomColor: COLORS.redShadow },
  signOut: { borderWidth: 2, borderColor: COLORS.chalkPink, backgroundColor: 'rgba(43,33,24,0.55)' },
  link: { fontFamily: FONT.heavy, color: COLORS.goldLight },

  // edit fields
  fieldLabel: { fontFamily: FONT.heavy, color: COLORS.ink },
  fieldOptional: { fontFamily: FONT.bold, color: COLORS.faint, fontSize: 12 },
  fieldInput: {
    fontFamily: FONT.bold, color: COLORS.ink, backgroundColor: '#FFFDF7', borderRadius: 10, borderWidth: 2, borderColor: COLORS.dash,
  },
  fieldFocused: { borderColor: COLORS.gold },
  fieldError: { borderColor: COLORS.red },
  fieldErrorText: { fontFamily: FONT.bold, color: COLORS.red, marginTop: 4 },
  lockedText: { flex: 1, fontFamily: FONT.body, color: COLORS.chalkMuted },
});