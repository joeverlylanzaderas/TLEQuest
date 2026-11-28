// mobile/src/components/AppHeader.tsx
// The gold "Welcome back" header shared by every main student and teacher tab.
// It loads what it needs itself (profile, unread count, class name), so a screen
// only has to render <AppHeader role="student" /> or <AppHeader role="teacher" />.
import { HEADER_BG, HEADER_TEXT, activeTheme } from '../theme/theme';
import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { Image } from 'expo-image'; // keeps the avatar on the phone's disk, so it loads instantly next time
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { thumbUrl } from '../utils/media';
import { loadProfile, getCachedProfile, peekSavedProfile } from '../utils/profileStore';
import { getMyClasses } from '../api/classrooms';
import { getUnreadNotifications } from '../api/notifications';
import { FullUser } from '../types/accounts';
import { useClassScope, selectedClassName } from '../utils/selectedClass';
import { useCoachTarget } from './CoachTour';


const GOLD = HEADER_BG;      // header background: gold, or blue in the School theme
const DARK = HEADER_TEXT;    // text and icons on the header: dark, or white in the School theme
const RED = '#DC2626';

// Profile + class name rarely change: reuse them for a minute across tabs so
// switching tabs doesn't refetch. The unread count is always refreshed.
let cache: { at: number; role: string; profile: FullUser | null; className: string } | null = null;
const TTL_MS = 60_000;

interface Props {
  role: 'student' | 'teacher';
  /** Overrides the default subtitle (class name for students, "Teacher's Portal" for teachers). */
  subtitle?: string;
  /** Extra content shown inside the gold header, under the welcome row. */
  children?: React.ReactNode;
  /**
   * Optional scroll position (px) of the screen under the header. When given, the header shrinks smoothly while the
   * screen scrolls down, leaving only the avatar, the section name and the bell, and expands again at the top.
   */
  scrollY?: Animated.Value;
  /**
   * With scrollY the header floats over the screen (so shrinking it never moves the content). The screen should pad
   * its content by this height; it is reported each time the header is laid out while fully expanded.
   */
  onExpandedHeight?: (height: number) => void;
}

const COLLAPSE_AT = 90; // px of scrolling for the header to be fully collapsed

export default function AppHeader({ role, subtitle, children, scrollY, onExpandedHeight }: Props) {
  const router = useRouter();
  const target = useCoachTarget(); // lets the guided tour light up the avatar and the bell
  const scope = useClassScope();
  const [profile, setProfile] = useState<FullUser | null>(getCachedProfile() ?? (cache?.role === role ? cache.profile : null));
  const [className, setClassName] = useState(cache?.role === role ? cache.className : '');
  const [unread, setUnread] = useState(0);
  const [kidsH, setKidsH] = useState<number | null>(null); // natural height of the children (class chips), measured once
  const yRef = React.useRef(0); // current scroll position, to know whether a layout happened while expanded
  React.useEffect(() => {
    if (!scrollY) return;
    const id = scrollY.addListener(({ value }) => { yRef.current = value; });
    return () => scrollY.removeListener(id);
  }, [scrollY]);

  // Cold start: show the copy saved on the phone while the server answers
  React.useEffect(() => {
    if (profile) return;
    peekSavedProfile().then((p) => { if (p) setProfile((cur) => cur ?? p); });
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const fresh = cache && cache.role === role && Date.now() - cache.at < TTL_MS;
          const [p, c, u] = await Promise.all([
            loadProfile(),
            fresh || role !== 'student' ? Promise.resolve(null) : getMyClasses(),
            getUnreadNotifications(),
          ]);
          if (!active) return;
          const name = role === 'student'
            ? (c && c.length > 0 ? c[0].class_name : fresh ? cache!.className : 'No class joined')
            : '';
          if (!fresh) cache = { at: Date.now(), role, profile: p, className: name };
          setProfile(p);
          setClassName(name);
          setUnread(u.length);
        } catch {
          // The header is decorative — never block a screen because it failed.
        }
      })();
      return () => { active = false; };
    }, [role])
  );

  const displayName = profile?.profile.first_name || profile?.username || '';
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  const sub = subtitle ?? (role === 'teacher'
    ? "Teacher's Portal"
    : scope.loaded ? selectedClassName(scope) : className || '');

  // 0 = full header, 1 = collapsed
  const t = scrollY
    ? scrollY.interpolate({ inputRange: [0, COLLAPSE_AT], outputRange: [0, 1], extrapolate: 'clamp' })
    : null;
  const headerAnim = t
    ? { paddingTop: t.interpolate({ inputRange: [0, 1], outputRange: [50, 42] }), paddingBottom: t.interpolate({ inputRange: [0, 1], outputRange: [20, 12] }) }
    : null;
  const rowAnim = t && children ? { marginBottom: t.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) } : null;
  // Only the small lines collapse. The name, the section and the bell never move sideways, so nothing reflows.
  const smallLineAnim = (h: number) =>
    t
      ? {
          height: t.interpolate({ inputRange: [0, 1], outputRange: [h, 0] }),
          opacity: t.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }),
          overflow: 'hidden' as const,
        }
      : null;
  const kidsAnim = t && kidsH != null
    ? {
        height: t.interpolate({ inputRange: [0, 1], outputRange: [kidsH, 0] }),
        opacity: t.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }),
        overflow: 'hidden' as const,
      }
    : null;

  return (
    <Animated.View
      style={[styles.header, t ? styles.headerFloating : null, headerAnim]}
      onLayout={t ? (e) => { if (yRef.current <= 1) onExpandedHeight?.(e.nativeEvent.layout.height); } : undefined}
    >
      <Animated.View style={[styles.row, children ? { marginBottom: 14 } : null, rowAnim]}>
        {/* The avatar shows the picture (or first letter) and opens Profile / Settings (student: Profile tab, teacher: Settings) */}
        <View {...target('header-avatar')}>
        <TouchableOpacity
          onPress={() => router.navigate((role === 'teacher' ? '/(teacher)/(tabs)/settings' : '/(student)/(tabs)/profile') as any)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Open profile and settings"
        >
          {profile?.profile.profile_picture ? (
            <Image
              source={{ uri: thumbUrl(profile.profile.profile_picture, 46) ?? profile.profile.profile_picture }}
              style={styles.avatarImg}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={profile.profile.profile_picture}
            />
          ) : (
            <View style={styles.avatarCircle}>
              {displayName ? (
                <Text style={styles.avatarInitial}>{displayName.charAt(0).toUpperCase()}</Text>
              ) : (
                <Ionicons name="person" size={22} color="#3A2B1A" />
              )}
            </View>
          )}
        </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          {t ? (
            <Animated.View style={smallLineAnim(15)}><Text style={styles.welcomeSmall} numberOfLines={1}>Welcome back,</Text></Animated.View>
          ) : (
            <Text style={styles.welcomeSmall}>Welcome back,</Text>
          )}
          <Text style={styles.welcomeName} numberOfLines={1}>{displayName ? `${displayName}!` : ' '}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          {t ? (
            <Animated.View style={smallLineAnim(15)}><Text style={styles.dateText} numberOfLines={1}>{today}</Text></Animated.View>
          ) : (
            <Text style={styles.dateText}>{today}</Text>
          )}
          <Text style={styles.subText} numberOfLines={1}>{sub}</Text>
        </View>
        <View {...target('header-bell')} style={{ marginLeft: 10 }}>
        <TouchableOpacity
          onPress={() => router.push((role === 'teacher' ? '/(teacher)/notifications' : '/(student)/notifications') as any)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="notifications" size={22} color={DARK} />
          {unread > 0 && <View style={styles.bellDot} />}
        </TouchableOpacity>
        </View>
      </Animated.View>
      {t && children ? (
        <Animated.View style={kidsAnim}>
          <View onLayout={(e) => { if (kidsH == null) setKidsH(e.nativeEvent.layout.height); }}>{children}</View>
        </Animated.View>
      ) : (
        children
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: GOLD, paddingTop: 50, paddingBottom: 20, paddingHorizontal: 20,
    borderBottomLeftRadius: 28, borderBottomRightRadius: 28,
    borderWidth: 1.5, borderTopWidth: 0, borderColor: DARK,
  },
  headerFloating: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
  row: { flexDirection: 'row', alignItems: 'center' },
    avatarCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: activeTheme === 'school' ? '#FFFFFF' : '#FFE08A', borderWidth: 1.5, borderColor: DARK, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    avatarImg: { width: 44, height: 44, borderRadius: 22, marginRight: 12, borderWidth: 1.5, borderColor: DARK },
  avatarInitial: { fontSize: 20, fontWeight: '900', color: '#3A2B1A' },
  welcomeSmall: { fontSize: 12, color: DARK },
  welcomeName: { fontSize: 18, fontWeight: '900', color: DARK },
  dateText: { fontSize: 11, color: DARK, fontWeight: '600' },
  subText: { fontSize: 11, color: DARK, fontWeight: '800', marginTop: 2, maxWidth: 140 },
  bellDot: { position: 'absolute', top: -2, right: -2, width: 10, height: 10, borderRadius: 5, backgroundColor: RED, borderWidth: 1, borderColor: DARK },
});