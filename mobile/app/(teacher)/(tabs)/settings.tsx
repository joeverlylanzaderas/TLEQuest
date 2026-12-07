// mobile/app/(teacher)/(tabs)/settings.tsx
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { T, activeTheme } from '../../../src/theme/theme';
import { FadeIn, Pop } from '../../../src/components/Motion';
import { useRouter, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';

import { useAuth } from '../../../src/context/AuthContext';
import { shrinkAvatar } from '../../../src/utils/shrinkAvatar';
import { updateMyProfile } from '../../../src/api/accounts';
import { loadProfile, getCachedProfile, setCachedProfile, peekSavedProfile } from '../../../src/utils/profileStore';
import { FullUser, ProfileUpdatePayload } from '../../../src/types/accounts';
import { thumbUrl } from '../../../src/utils/media';
import { useToast } from '../../../src/components/Toast';
import ThemePicker from '../../../src/components/ThemePicker';
import ConfirmModal from '../../../src/components/ConfirmModal';
import { ReviewAppRow, useReviewBeforeSignOut } from '../../../src/components/ReviewAppRow';
import AvatarCropModal from '../../../src/components/AvatarCropModal';
import { HowItWorksRow } from '../../../src/components/HowItWorks';
import { GuidedTourRow } from '../../../src/components/CoachTour';
import { LegalRow } from '../../../src/components/LegalDocs';
import { NAV_CLEARANCE } from '../../../src/components/FloatingTabBar';
import { TeacherBackground } from '../../../src/components/TeacherBackground';
import { useTeacherSidebar } from '../../../src/components/TeacherSidebar';
import BlockLoader from '../../../src/components/BlockLoader';

const GOLD = T('#EBB852');
const CREAM = T('#F5EDD8');
const DARK = T('#3A2B1A');
const BROWN = T('#5C2C16');
const MUTED = T('#8A6A2A');
const BORDER = T('#EADEC9');
const RED = '#B3261E';

const IS_SCHOOL = activeTheme === 'school';
const ACCENT = IS_SCHOOL ? '#15366B' : '#9E3B33';
const HERO_BG = IS_SCHOOL ? '#15366B' : GOLD;
const HERO_GLOW = IS_SCHOOL ? '#5B8FD9' : '#EBB852';
const HERO_TEXT = IS_SCHOOL ? '#FFFFFF' : DARK;
const HERO_SUB = IS_SCHOOL ? '#DCE7F7' : '#5C3A21';
const RING = IS_SCHOOL ? '#93C5FD' : ACCENT;
const ICON_MAIN = IS_SCHOOL ? '#15366B' : ACCENT;
const ROW_TINTS = IS_SCHOOL ? ['#15366B', '#2F6FD0', '#5B8FD9'] : ['#9E3B33', '#D97706', '#EBB852'];

interface EditableFields {
  first_name: string;
  middle_name: string;
  last_name: string;
  email: string;
  occupation: string;
  school: string;
}

const EMPTY_FIELDS: EditableFields = {
  first_name: '',
  middle_name: '',
  last_name: '',
  email: '',
  occupation: '',
  school: '',
};

export default function TeacherSettings() {
  const toast = useToast();
  const { signOut } = useAuth();
  const { signOutAfterReviewPrompt, reviewPrompt } = useReviewBeforeSignOut('teacher');
  const { openSidebar } = useTeacherSidebar();
  const router = useRouter();

  const [profile, setProfile] = useState<FullUser | null>(getCachedProfile());
  const [isLoading, setIsLoading] = useState(!getCachedProfile());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [fields, setFields] = useState<EditableFields>(EMPTY_FIELDS);
  const [pendingImage, setPendingImage] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [showSignOut, setShowSignOut] = useState(false);

  function confirmSignOut() {
    setShowSignOut(true);
  }

  async function loadData() {
    setError('');
    try {
      const data = await loadProfile();
      setProfile(data);
    } catch {
      if (!getCachedProfile()) setError('Could not load your profile. Pull down to try again.');
    }
  }

  React.useEffect(() => {
    if (profile) return;
    peekSavedProfile().then((p) => {
      if (p) { setProfile((cur) => cur ?? p); setIsLoading(false); }
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData().finally(() => setIsLoading(false));
    }, [])
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadData();
    setIsRefreshing(false);
  }

  function startEditing() {
    if (!profile) return;
    const p = profile.profile;
    setFields({
      first_name: p.first_name ?? '',
      middle_name: p.middle_name ?? '',
      last_name: p.last_name ?? '',
      email: p.email ?? '',
      occupation: p.occupation ?? '',
      school: p.school ?? '',
    });
    setPendingImage(null);
    setIsEditing(true);
  }

  function cancelEditing() {
    setPendingImage(null);
    setIsEditing(false);
  }

  function updateField(key: keyof EditableFields, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  async function handlePickPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Please allow photo library access to change your profile picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 1,
    });

    if (result.canceled || !result.assets?.[0]) return;
    setCropSource(result.assets[0].uri);
  }

  async function handleCropped(croppedUri: string) {
    setCropSource(null);
    const small = await shrinkAvatar(croppedUri);
    setPendingImage({ uri: small.uri, name: `profile_picture.${small.ext}`, type: small.type });
  }

  async function handleSave() {
    if (fields.first_name.trim() === '' || fields.last_name.trim() === '') {
      Alert.alert('Missing info', 'First and last name are required.');
      return;
    }

    setIsSaving(true);
    try {
      const payload: ProfileUpdatePayload = {
        first_name: fields.first_name.trim(),
        middle_name: fields.middle_name.trim(),
        last_name: fields.last_name.trim(),
        email: fields.email.trim(),
        occupation: fields.occupation.trim(),
        school: fields.school.trim(),
      };
      if (pendingImage) {
        payload.profile_picture = pendingImage;
      }

      const updated = await updateMyProfile(payload);
      setCachedProfile(updated);
      setProfile(updated);
      setPendingImage(null);
      setIsEditing(false);
      toast.success('Profile saved');
    } catch (e: any) {
      const message =
        e?.response?.data?.email?.[0] ||
        e?.response?.data?.detail ||
        'Could not save changes. Please check your info and try again.';
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  }

  if (!profile) {
    return (
      <View style={styles.screen}>
        <TeacherBackground />
        <SafeAreaView style={styles.centerFill}>
          {error ? (
            <>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryButton} onPress={handleRefresh}>
                <Text style={styles.retryButtonText}>Try Again</Text>
              </TouchableOpacity>
            </>
          ) : (
            <BlockLoader />
          )}
        </SafeAreaView>
      </View>
    );
  }

  const p = profile.profile;
  const fullName = [p.first_name, p.last_name].filter(Boolean).join(' ') || profile.username;
  const avatarUrl = pendingImage?.uri || thumbUrl(p.profile_picture, 100);
  const joinedShort = new Date(profile.date_joined).toLocaleDateString(undefined, {
    month: 'short', year: 'numeric',
  });

  const avatar = (
    <View style={styles.avatarRing}>
      {avatarUrl ? (
        <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
      ) : (
        <View style={[styles.avatarImage, styles.avatarFallback]}>
          <Ionicons name="person" size={44} color={DARK} />
        </View>
      )}
      {isEditing && (
        <View style={styles.avatarEditBadge}>
          <Ionicons name="camera" size={14} color="#fff" />
        </View>
      )}
    </View>
  );

  // =========================================================================
  // EDIT MODE
  // =========================================================================
  if (isEditing) {
    return (
      <View style={styles.screen}>
        <TeacherBackground />
        <SafeAreaView style={{ flex: 1 }} edges={['top']}>
          <View style={styles.editBar}>
            <TouchableOpacity onPress={cancelEditing} disabled={isSaving} hitSlop={8}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.editTitle}>Edit Profile</Text>
            <TouchableOpacity onPress={handleSave} disabled={isSaving} style={styles.saveButton}>
              {isSaving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveButtonText}>Save</Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.editContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.editAvatarBlock}>
              <TouchableOpacity onPress={handlePickPhoto} activeOpacity={0.8}>{avatar}</TouchableOpacity>
              <TouchableOpacity onPress={handlePickPhoto}>
                <Text style={styles.changePhotoText}>{pendingImage ? 'Choose a different photo' : 'Change photo'}</Text>
              </TouchableOpacity>
            </View>
            <AvatarCropModal
              visible={cropSource !== null}
              uri={cropSource}
              onCancel={() => setCropSource(null)}
              onDone={handleCropped}
            />

            <View style={styles.formCard}>
              <FormField label="First Name" value={fields.first_name} onChangeText={(v) => updateField('first_name', v)} />
              <FormField label="Middle Name" value={fields.middle_name} onChangeText={(v) => updateField('middle_name', v)} />
              <FormField label="Last Name" value={fields.last_name} onChangeText={(v) => updateField('last_name', v)} />
              <FormField
                label="Email"
                value={fields.email}
                onChangeText={(v) => updateField('email', v)}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <FormField label="School" value={fields.school} onChangeText={(v) => updateField('school', v)} />
              <FormField label="Occupation / Subject" value={fields.occupation} onChangeText={(v) => updateField('occupation', v)} isLast />
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    );
  }

  // =========================================================================
  // VIEW MODE
  // =========================================================================
  return (
    <View style={styles.screen}>
      <TeacherBackground />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Top bar with sidebar drawer trigger */}
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={openSidebar}
            style={styles.menuBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open navigation menu"
          >
            <Ionicons name="menu" size={22} color={DARK} />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>Profile & Settings</Text>
          <View style={{ width: 42 }} />
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={BROWN} />}
        >
          {/* Floating Hero Profile Banner */}
          <FadeIn>
            <View style={styles.heroGlowWrap}>
              <View style={styles.top}>
                <View style={styles.shapeA} />
                <View style={styles.shapeB} />
                {avatar}
                <Text style={styles.name} numberOfLines={2}>{fullName}</Text>
                <Text style={styles.username}>@{profile.username}</Text>
                <View style={styles.chipsRow}>
                  <View style={styles.chip}><Text style={styles.chipText}>TEACHER</Text></View>
                  <View style={styles.chip}><Text style={styles.chipText}>Joined {joinedShort}</Text></View>
                </View>
              </View>
            </View>
          </FadeIn>

          {/* Round shortcut buttons (overlap the hero card) */}
          <View style={styles.circleRow}>
            <TouchableOpacity style={styles.circleItem} onPress={startEditing} activeOpacity={0.85}>
              <Pop delay={200} style={styles.circleBtn}><Ionicons name="pencil" size={21} color={ICON_MAIN} /></Pop>
              <Text style={styles.circleLabel}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.circleItem}
              onPress={() => router.push({ pathname: '/change-password', params: { from: '/(teacher)/(tabs)/settings' } })}
              activeOpacity={0.85}
            >
              <Pop delay={280} style={styles.circleBtn}><Ionicons name="key" size={21} color={ICON_MAIN} /></Pop>
              <Text style={styles.circleLabel}>Password</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.circleItem} onPress={confirmSignOut} activeOpacity={0.85}>
              <Pop delay={360} style={styles.circleBtn}><Ionicons name="log-out-outline" size={23} color={RED} /></Pop>
              <Text style={styles.circleLabel}>Sign Out</Text>
            </TouchableOpacity>
          </View>

          <FadeIn delay={220}>
            <View style={styles.body}>
              <Text style={styles.sectionLabel}>Details</Text>
              <View style={styles.infoCard}>
                <InfoRow icon="school" label="School" value={p.school || '—'} tint={ROW_TINTS[0]} />
                <InfoRow icon="briefcase" label="Subject" value={p.occupation || '—'} tint={ROW_TINTS[1]} />
                <InfoRow icon="mail" label="Email" value={p.email || '—'} tint={ROW_TINTS[2]} isLast />
              </View>

              <ThemePicker />

              <HowItWorksRow role="teacher" />
              <GuidedTourRow />
              <LegalRow />
              <ReviewAppRow role="teacher" />
            </View>
          </FadeIn>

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
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function InfoRow({ icon, label, value, isLast, tint }: { icon: any; label: string; value: string; isLast?: boolean; tint?: string }) {
  return (
    <View style={[styles.infoRow, isLast && { borderBottomWidth: 0 }]}>
      <View style={[styles.infoIcon, { backgroundColor: tint ?? ACCENT }]}>
        <Ionicons name={icon} size={15} color="#FFFFFF" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue} numberOfLines={1}>{value}</Text>
      </View>
    </View>
  );
}

function FormField({
  label,
  value,
  onChangeText,
  keyboardType,
  autoCapitalize,
  isLast,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: 'default' | 'email-address';
  autoCapitalize?: 'none' | 'words' | 'sentences';
  isLast?: boolean;
}) {
  return (
    <View style={[styles.formFieldRow, isLast && { borderBottomWidth: 0 }]}>
      <Text style={styles.formLabel}>{label}</Text>
      <TextInput
        style={styles.formInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={label}
        placeholderTextColor="#B8A671"
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? 'words'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  scrollContent: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: NAV_CLEARANCE },

  // top bar
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 8 },
  menuBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.88)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)', alignItems: 'center', justifyContent: 'center' },
  topBarTitle: { fontSize: 16, fontWeight: '900', color: DARK },

  // hero profile card
  heroGlowWrap: { borderRadius: 28, shadowColor: HERO_GLOW, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.38, shadowRadius: 12, elevation: 7 },
  top: { backgroundColor: HERO_BG, alignItems: 'center', overflow: 'hidden', borderRadius: 28, paddingTop: 22, paddingBottom: 46, paddingHorizontal: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.38)' },
  shapeA: { position: 'absolute', width: 140, height: 140, borderRadius: 30, right: -40, top: -30, backgroundColor: 'rgba(255,255,255,0.16)', transform: [{ rotate: '25deg' }] },
  shapeB: { position: 'absolute', width: 100, height: 100, borderRadius: 26, left: -30, bottom: 24, backgroundColor: 'rgba(255,255,255,0.16)', transform: [{ rotate: '25deg' }] },
  avatarRing: { width: 98, height: 98, borderRadius: 49, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 3.5, borderColor: RING, marginBottom: 10 },
  avatarImage: { width: 88, height: 88, borderRadius: 44 },
  avatarFallback: { backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center' },
  avatarEditBadge: { position: 'absolute', bottom: 0, right: 0, width: 30, height: 30, borderRadius: 15, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  name: { fontSize: 21, fontWeight: '900', color: HERO_TEXT, textAlign: 'center' },
  username: { fontSize: 13, color: HERO_SUB, marginTop: 2, fontWeight: '600' },
  chipsRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: { backgroundColor: 'rgba(255,255,255,0.28)', borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 },
  chipText: { fontSize: 10.5, fontWeight: '900', color: HERO_TEXT, letterSpacing: 0.4 },

  // round shortcut buttons
  circleRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: -28, paddingHorizontal: 18 },
  circleItem: { alignItems: 'center', width: 80 },
  circleBtn: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, borderWidth: 1, borderColor: BORDER },
  circleLabel: { fontSize: 11.5, fontWeight: '800', color: DARK, marginTop: 6 },

  body: { paddingTop: 20 },
  sectionLabel: { fontSize: 12, fontWeight: '800', color: DARK, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 10, marginLeft: 4 },

  // details list
  infoCard: { backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: 'rgba(58,43,26,0.06)', paddingHorizontal: 16, paddingVertical: 4, marginBottom: 6 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(58,43,26,0.1)', borderStyle: 'dashed' },
  infoIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  infoLabel: { fontSize: 10, fontWeight: '800', color: MUTED, letterSpacing: 0.6, textTransform: 'uppercase' },
  infoValue: { fontSize: 14, fontWeight: '700', color: DARK, marginTop: 1 },

  // edit mode
  editBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 },
  editTitle: { fontSize: 17, fontWeight: '900', color: DARK },
  cancelText: { fontSize: 14, color: MUTED, fontWeight: '800' },
  saveButton: { backgroundColor: ACCENT, borderRadius: 20, paddingHorizontal: 20, paddingVertical: 8, minWidth: 68, alignItems: 'center' },
  saveButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  editContent: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: NAV_CLEARANCE },
  editAvatarBlock: { alignItems: 'center', marginTop: 6, marginBottom: 14 },
  changePhotoText: { color: ACCENT, fontWeight: '800', fontSize: 13 },

  formCard: { backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(58,43,26,0.06)', paddingHorizontal: 16, marginBottom: 20 },
  formFieldRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(58,43,26,0.1)' },
  formLabel: { fontSize: 11, fontWeight: '700', color: MUTED, letterSpacing: 0.4, marginBottom: 4, textTransform: 'uppercase' },
  formInput: { fontSize: 15, fontWeight: '600', color: DARK, padding: 0 },

  errorText: { fontSize: 14, color: MUTED, textAlign: 'center', marginBottom: 16 },
  retryButton: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, backgroundColor: GOLD },
  retryButtonText: { color: DARK, fontWeight: '700' },
});