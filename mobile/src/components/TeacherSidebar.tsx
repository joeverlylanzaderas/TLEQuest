// mobile/src/components/TeacherSidebar.tsx
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  ImageSourcePropType,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, activeTheme } from '../theme/theme';
import { thumbUrl } from '../utils/media';
import { loadProfile, getCachedProfile, peekSavedProfile } from '../utils/profileStore';
import { getUnreadNotifications } from '../api/notifications';
import { FullUser } from '../types/accounts';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const IS_SCHOOL = activeTheme === 'school';
const GLASS_BASE = IS_SCHOOL
  ? Platform.OS === 'ios' ? 'rgba(244, 248, 254, 0.76)' : 'rgba(244, 248, 254, 0.95)'
  : Platform.OS === 'ios' ? 'rgba(253, 246, 239, 0.76)' : 'rgba(253, 246, 239, 0.95)';
const GLASS_BORDER = 'rgba(255, 255, 255, 0.88)';
const PROFILE_CARD_BORDER = IS_SCHOOL
  ? 'rgba(21, 54, 107, 0.22)'
  : 'rgba(255, 255, 255, 0.92)';
const ACCENT = IS_SCHOOL ? '#15366B' : '#9E3B33';
const DARK = T('#2E2216');
const MUTED = T('#5D4D3F');
const DIVIDER = IS_SCHOOL ? 'rgba(21, 54, 107, 0.10)' : 'rgba(58, 43, 26, 0.10)';
const RED = '#DC2626';

// Full-height sunrise horizon mesh matching TeacherBackground (same RGB per layer to prevent banding)
const MESH_CORAL_VERTICAL: [string, string, string, string, string] = IS_SCHOOL
  ? [
      'rgba(147, 197, 253, 0)',
      'rgba(147, 197, 253, 0)',
      'rgba(147, 197, 253, 0.16)',
      'rgba(147, 197, 253, 0.26)',
      'rgba(147, 197, 253, 0.18)',
    ]
  : [
      'rgba(250, 135, 104, 0)',
      'rgba(250, 135, 104, 0)',
      'rgba(250, 135, 104, 0.16)',
      'rgba(250, 135, 104, 0.24)',
      'rgba(250, 135, 104, 0.14)',
    ];

const MESH_PEACH_DIAGONAL: [string, string, string, string] = IS_SCHOOL
  ? [
      'rgba(255, 224, 158, 0)',
      'rgba(255, 224, 158, 0)',
      'rgba(255, 224, 158, 0.20)',
      'rgba(255, 224, 158, 0.28)',
    ]
  : [
      'rgba(255, 193, 150, 0)',
      'rgba(255, 193, 150, 0)',
      'rgba(255, 193, 150, 0.22)',
      'rgba(255, 193, 150, 0.30)',
    ];

const MESH_MIST_BOTTOM: [string, string, string, string] = IS_SCHOOL
  ? [
      'rgba(124, 174, 244, 0)',
      'rgba(124, 174, 244, 0)',
      'rgba(124, 174, 244, 0.18)',
      'rgba(124, 174, 244, 0.30)',
    ]
  : [
      'rgba(186, 210, 242, 0)',
      'rgba(186, 210, 242, 0)',
      'rgba(186, 210, 242, 0.22)',
      'rgba(186, 210, 242, 0.36)',
    ];

const GUTTER = 16;
const DRAWER_WIDTH = 288;

interface SidebarContextType {
  isOpen: boolean;
  openSidebar: () => void;
  closeSidebar: () => void;
  toggleSidebar: () => void;
}

const SidebarContext = createContext<SidebarContextType>({
  isOpen: false,
  openSidebar: () => {},
  closeSidebar: () => {},
  toggleSidebar: () => {},
});

export const useTeacherSidebar = () => useContext(SidebarContext);

const NAV_ITEMS = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    route: '/(teacher)/(tabs)/dashboard',
    matchPrefixes: ['/dashboard'],
    icon: (color: string, size: number) => (
      <Ionicons name="home-outline" size={size} color={color} />
    ),
  },
  {
    key: 'progress',
    label: 'Progress',
    route: '/(teacher)/(tabs)/progress',
    matchPrefixes: ['/progress'],
    icon: (color: string, size: number) => (
      <MaterialCommunityIcons name="chart-box-outline" size={size} color={color} />
    ),
  },
  {
    key: 'quests',
    label: 'Quests',
    route: '/(teacher)/(tabs)/quests',
    matchPrefixes: ['/quests', '/create-quest', '/quest/'],
    icon: (color: string, size: number) => (
      <MaterialCommunityIcons name="script-text-outline" size={size} color={color} />
    ),
  },
  {
    key: 'review',
    label: 'Review',
    route: '/(teacher)/(tabs)/submissions',
    matchPrefixes: ['/submissions', '/submissions-list', '/submission/'],
    icon: (color: string, size: number) => (
      <MaterialCommunityIcons name="check-decagram-outline" size={size} color={color} />
    ),
  },
  {
    key: 'classes',
    label: 'Classes',
    route: '/(teacher)/manage-classes',
    matchPrefixes: ['/manage-classes', '/class/'],
    icon: (color: string, size: number) => (
      <MaterialCommunityIcons name="sign-real-estate" size={size} color={color} />
    ),
  },
  {
    key: 'settings',
    label: 'Settings',
    route: '/(teacher)/(tabs)/settings',
    matchPrefixes: ['/settings'],
    icon: (color: string, size: number) => (
      <Ionicons name="settings-outline" size={size} color={color} />
    ),
  },
];

function getFormattedToday(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export function TeacherSidebarProvider({
  children,
  logoSource,
  onLogout,
}: {
  children: React.ReactNode;
  logoSource?: ImageSourcePropType;
  onLogout: () => void | Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [profile, setProfile] = useState<FullUser | null>(() => getCachedProfile());
  const [unreadCount, setUnreadCount] = useState(0);
  const [formattedDate, setFormattedDate] = useState<string>(() => getFormattedToday());

  const slideAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const lastFetchedAtRef = useRef<number>(0);
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();

  const openSidebar = useCallback(() => setIsOpen(true), []);
  const closeSidebar = useCallback(() => setIsOpen(false), []);
  const toggleSidebar = useCallback(() => setIsOpen((prev) => !prev), []);

  const syncDate = useCallback(() => {
    setFormattedDate(getFormattedToday());
  }, []);

  useEffect(() => {
    syncDate();
    const interval = setInterval(syncDate, 60_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncDate();
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [syncDate]);

  useEffect(() => {
    if (!profile) {
      peekSavedProfile().then((saved) => {
        if (saved) setProfile((cur) => cur ?? saved);
      });
    }
  }, [profile]);

  useEffect(() => {
    const now = Date.now();
    if (now - lastFetchedAtRef.current < 30_000) return;
    lastFetchedAtRef.current = now;

    let active = true;
    Promise.all([
      loadProfile().catch(() => null),
      getUnreadNotifications().catch(() => []),
    ]).then(([p, unread]) => {
      if (!active) return;
      if (p) setProfile(p);
      setUnreadCount(unread.length);
    });

    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: isOpen ? 0 : -DRAWER_WIDTH,
        duration: isOpen ? 210 : 170,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdropAnim, {
        toValue: isOpen ? 1 : 0,
        duration: isOpen ? 200 : 160,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isOpen, slideAnim, backdropAnim]);

  const displayName =
    profile?.profile.first_name || profile?.username || 'Teacher';
  const avatarPicture = profile?.profile.profile_picture;

  const isRouteActive = (prefixes: string[]) =>
    prefixes.some((prefix) => pathname.includes(prefix));

  const navigateTo = useCallback(
    (route: string, active?: boolean) => {
      setIsOpen(false);
      if (active) return;
      requestAnimationFrame(() => {
        router.navigate(route as any);
      });
    },
    [router]
  );

  const handleLogoutPress = async () => {
    setIsOpen(false);
    await onLogout();
  };

  return (
    <SidebarContext.Provider
      value={{
        isOpen,
        openSidebar,
        closeSidebar,
        toggleSidebar,
      }}
    >
      <View style={styles.root}>
        {children}

        {/* Full-screen dim backdrop outside the drawer */}
        <AnimatedPressable
          onPress={closeSidebar}
          pointerEvents={isOpen ? 'auto' : 'none'}
          style={[styles.backdrop, { opacity: backdropAnim }]}
        />

        {/* Slide-Over Glassmorphism Drawer */}
        <Animated.View
          pointerEvents={isOpen ? 'auto' : 'none'}
          renderToHardwareTextureAndroid
          style={[
            styles.drawer,
            {
              width: DRAWER_WIDTH,
              transform: [{ translateX: slideAnim }],
            },
          ]}
        >
          <View
            style={[
              styles.drawerInner,
              {
                paddingTop: insets.top + 8,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            {/* Native frosted blur on iOS; zero-lag translucent glass layer on Android */}
            {Platform.OS === 'ios' && (
              <BlurView
                intensity={65}
                tint="light"
                style={StyleSheet.absoluteFill}
              />
            )}

            {/* Translucent warm cream frosted surface tint */}
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: GLASS_BASE }]}
            />

            {/* Full-drawer sunrise horizon 2D gradient mesh */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              {/* Layer 1: Coral-salmon horizon glow */}
              <LinearGradient
                colors={MESH_CORAL_VERTICAL}
                locations={[0, 0.36, 0.58, 0.78, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              {/* Layer 2: Warm peach-sun diagonal wash */}
              <LinearGradient
                colors={MESH_PEACH_DIAGONAL}
                locations={[0, 0.34, 0.64, 1]}
                start={{ x: 0.85, y: 0.15 }}
                end={{ x: 0.15, y: 0.85 }}
                style={StyleSheet.absoluteFill}
              />
              {/* Layer 3: Cool ice-blue lower mist */}
              <LinearGradient
                colors={MESH_MIST_BOTTOM}
                locations={[0, 0.56, 0.80, 1]}
                start={{ x: 0.25, y: 0 }}
                end={{ x: 0.75, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </View>

            {/* ---------- Header: logo ---------- */}
            <Pressable onPress={closeSidebar} style={styles.logoContainer}>
              {logoSource ? (
                <Image
                  source={logoSource}
                  style={styles.logo}
                  contentFit="contain"
                />
              ) : (
                <View style={styles.brandWordmarkWrap}>
                  <View style={styles.brandIconBadge}>
                    <MaterialCommunityIcons name="chef-hat" size={30} color="#FFFFFF" />
                  </View>
                  <View>
                    <Text style={styles.brandTitle}>TLEQuest</Text>
                    <Text style={styles.brandTagline}>TEACHER PORTAL</Text>
                  </View>
                </View>
              )}
            </Pressable>

            {/* ---------- Frosted Glass Profile Card ---------- */}
            <View style={styles.profileCard}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => navigateTo('/(teacher)/(tabs)/settings', isRouteActive(['/settings']))}
                style={styles.profileTapArea}
                accessibilityRole="button"
                accessibilityLabel="Open profile and settings"
              >
                {avatarPicture ? (
                  <Image
                    source={{ uri: thumbUrl(avatarPicture, 48) ?? avatarPicture }}
                    style={styles.avatarImg}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    recyclingKey={avatarPicture}
                  />
                ) : (
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarInitial}>
                      {displayName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}

                <View style={styles.greetingBox}>
                  <Text style={styles.helloText}>Hello,</Text>
                  <Text style={styles.teacherNameText} numberOfLines={1}>
                    {displayName}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => navigateTo('/(teacher)/notifications', isRouteActive(['/notifications']))}
                style={styles.bellButton}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Open notifications"
              >
                <Ionicons name="notifications" size={22} color={ACCENT} />
                {unreadCount > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            </View>

            <View style={styles.divider} />

            {/* ---------- Navigation (Instant 1-Tap) ---------- */}
            <ScrollView
              style={styles.navScroll}
              contentContainerStyle={styles.navList}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
            >
              {NAV_ITEMS.map((item) => {
                const active = isRouteActive(item.matchPrefixes);
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => navigateTo(item.route, active)}
                    style={({ pressed }) => [
                      styles.navItem,
                      active && styles.navItemActive,
                      pressed && !active && styles.navItemPressed,
                    ]}
                  >
                    <View style={styles.iconSlot}>
                      {item.icon(active ? '#FFFFFF' : ACCENT, 22)}
                    </View>
                    <Text
                      style={[
                        styles.navLabel,
                        active ? styles.navLabelActive : styles.navLabelInactive,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* ---------- Footer: date + log out ---------- */}
            <View style={styles.footer}>
              <View style={styles.divider} />
              <Text style={styles.dateText}>{formattedDate}</Text>
              <Pressable
                onPress={handleLogoutPress}
                style={({ pressed }) => [styles.logoutRow, pressed && styles.navItemPressed]}
              >
                <Ionicons name="log-out-outline" size={22} color={ACCENT} />
                <Text style={styles.logoutText}>Log out</Text>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </View>
    </SidebarContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 16, 28, 0.34)',
    zIndex: 30,
    elevation: 8,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderTopRightRadius: 28,
    borderBottomRightRadius: 28,
    shadowColor: '#1E1B2E',
    shadowOffset: { width: 8, height: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 14,
    zIndex: 40,
  },
  drawerInner: {
    flex: 1,
    overflow: 'hidden',
    borderTopRightRadius: 28,
    borderBottomRightRadius: 28,
    borderRightWidth: 1.5,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: GLASS_BORDER,
  },

  logoContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: GUTTER,
    paddingTop: 4,
    paddingBottom: 14,
  },
  logo: { width: DRAWER_WIDTH - GUTTER * 2, height: 120 },
  brandWordmarkWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  brandIconBadge: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: { fontSize: 26, fontWeight: '900', color: DARK, letterSpacing: -0.5 },
  brandTagline: { fontSize: 10, fontWeight: '800', color: ACCENT, letterSpacing: 1.4, marginTop: 1 },

  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    marginHorizontal: GUTTER,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: PROFILE_CARD_BORDER,
  },
  profileTapArea: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10, marginRight: 8 },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: IS_SCHOOL ? '#FFFFFF' : '#FFE08A',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: '#FFFFFF' },
  avatarInitial: { fontSize: 20, fontWeight: '900', color: DARK },
  greetingBox: { flex: 1 },
  helloText: { fontSize: 12, fontWeight: '600', color: MUTED },
  teacherNameText: { fontSize: 17, fontWeight: '900', color: DARK, marginTop: 1 },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: RED,
    borderRadius: 9,
    minWidth: 17,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },

  divider: { height: 1, backgroundColor: DIVIDER, marginHorizontal: GUTTER + 4, marginTop: 18 },

  navScroll: { flex: 1 },
  navList: { paddingTop: 14, paddingBottom: 8, gap: 4 },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: GUTTER,
    height: 50,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  navItemActive: {
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  navItemPressed: { backgroundColor: 'rgba(255, 255, 255, 0.45)' },
  iconSlot: { width: 28, alignItems: 'center' },
  navLabel: { marginLeft: 12, fontSize: 16, fontWeight: '800' },
  navLabelActive: { color: '#FFFFFF' },
  navLabelInactive: { color: DARK },

  footer: { paddingHorizontal: GUTTER },
  dateText: { fontSize: 12, fontWeight: '700', color: MUTED, marginTop: 14, paddingHorizontal: 18 },
  logoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 50,
    marginTop: 6,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  logoutText: { fontSize: 16, fontWeight: '800', color: DARK },
});