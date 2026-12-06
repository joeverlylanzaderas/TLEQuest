import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface NavItem {
  key: string;
  label: string;
  route: string;
  matchPrefixes: string[];
  icon: (color: string, size: number) => React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    route: '/(teacher)/dashboard',
    matchPrefixes: ['/dashboard'],
    icon: (color, size) => <Ionicons name="home-outline" size={size} color={color} />,
  },
  {
    key: 'progress',
    label: 'Progress',
    route: '/(teacher)/progress',
    matchPrefixes: ['/progress'],
    icon: (color, size) => (
      <MaterialCommunityIcons name="chart-box-outline" size={size} color={color} />
    ),
  },
  {
    key: 'quests',
    label: 'Quests',
    route: '/(teacher)/quests',
    matchPrefixes: ['/quests', '/create-quest', '/quest/'],
    icon: (color, size) => (
      <MaterialCommunityIcons name="script-text-outline" size={size} color={color} />
    ),
  },
  {
    key: 'review',
    label: 'Review',
    route: '/(teacher)/submissions',
    matchPrefixes: ['/submissions', '/submissions-list', '/submission/'],
    icon: (color, size) => (
      <MaterialCommunityIcons name="check-decagram-outline" size={size} color={color} />
    ),
  },
  {
    key: 'classes',
    label: 'Classes',
    route: '/(teacher)/manage-classes',
    matchPrefixes: ['/manage-classes', '/class/'],
    icon: (color, size) => (
      <MaterialCommunityIcons name="sign-real-estate" size={size} color={color} />
    ),
  },
  {
    key: 'settings',
    label: 'Settings',
    route: '/(teacher)/settings',
    matchPrefixes: ['/settings'],
    icon: (color, size) => <Ionicons name="settings-outline" size={size} color={color} />,
  },
];

interface TeacherSidebarProps {
  teacherName?: string;
  avatarUri?: string;
  unreadNotifications?: number;
  logoSource?: ImageSourcePropType;
  onPressNotifications?: () => void;
  onLogout: () => void;
}

const EXPANDED_WIDTH = 236;
const COLLAPSED_WIDTH = 72;

export function TeacherSidebar({
  teacherName = 'Teacher',
  avatarUri,
  unreadNotifications = 0,
  logoSource,
  onPressNotifications,
  onLogout,
}: TeacherSidebarProps) {
  const [collapsed, setCollapsed] = useState(true);
  const widthAnim = useRef(new Animated.Value(COLLAPSED_WIDTH)).current;
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    Animated.spring(widthAnim, {
      toValue: collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH,
      useNativeDriver: false,
      friction: 9,
      tension: 65,
    }).start();
  }, [collapsed, widthAnim]);

  const formattedDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const isRouteActive = (prefixes: string[]) =>
    prefixes.some((prefix) => pathname.includes(prefix));

  return (
    <Animated.View
      style={[
        styles.sidebar,
        {
          width: widthAnim,
          paddingTop: Math.max(insets.top, 16),
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      {/* Top Brand Logo & Collapse Toggle */}
      <Pressable
        onPress={() => setCollapsed((prev) => !prev)}
        style={styles.logoContainer}
        accessibilityRole="button"
        accessibilityLabel={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {logoSource ? (
          <Image
            source={logoSource}
            style={collapsed ? styles.logoCollapsed : styles.logoExpanded}
            resizeMode="contain"
          />
        ) : (
          <View style={styles.logoFallbackBadge}>
            <Text style={styles.logoFallbackText}>{collapsed ? 'TQ' : 'TLEQuest'}</Text>
          </View>
        )}
      </Pressable>

      {/* Profile & Notification Block */}
      {collapsed ? (
        <View style={styles.collapsedHeaderGroup}>
          <Pressable onPress={onPressNotifications} style={styles.bellButton}>
            <Ionicons name="notifications" size={22} color="#9E3B33" />
            {unreadNotifications > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadNotifications}</Text>
              </View>
            )}
          </Pressable>

          <View style={styles.divider} />

          <Pressable onPress={() => setCollapsed(false)} style={styles.avatarRing}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
            ) : (
              <Ionicons name="person" size={22} color="#5C768D" />
            )}
          </Pressable>

          <View style={styles.divider} />
        </View>
      ) : (
        <View style={styles.expandedHeaderGroup}>
          <View style={styles.dividerFull} />
          <View style={styles.profileRow}>
            <View style={styles.avatarRing}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
              ) : (
                <Ionicons name="person" size={22} color="#5C768D" />
              )}
            </View>

            <View style={styles.greetingBox}>
              <Text style={styles.helloText}>Hello,</Text>
              <Text style={styles.teacherNameText} numberOfLines={1}>
                {teacherName}
              </Text>
            </View>

            <Pressable onPress={onPressNotifications} style={styles.bellButton}>
              <Ionicons name="notifications" size={22} color="#9E3B33" />
              {unreadNotifications > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unreadNotifications}</Text>
                </View>
              )}
            </Pressable>
          </View>
          <View style={styles.dividerFull} />
        </View>
      )}

      {/* Navigation Items */}
      <View style={styles.navList}>
        {NAV_ITEMS.map((item) => {
          const active = isRouteActive(item.matchPrefixes);
          const iconColor = active ? '#FFFFFF' : '#9E3B33';

          return (
            <Pressable
              key={item.key}
              onPress={() => router.push(item.route as any)}
              style={[
                styles.navItemBase,
                collapsed ? styles.navItemCollapsed : styles.navItemExpanded,
                active &&
                  (collapsed
                    ? styles.navItemCollapsedActive
                    : styles.navItemExpandedActive),
              ]}
            >
              <View style={styles.iconSlot}>{item.icon(iconColor, 22)}</View>
              {!collapsed && (
                <Text
                  style={[
                    styles.navLabel,
                    active ? styles.navLabelActive : styles.navLabelInactive,
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>

      {/* Footer: Date Stamp + Log Out */}
      <View style={styles.footer}>
        {!collapsed && <Text style={styles.dateText}>{formattedDate}</Text>}
        <View style={collapsed ? styles.divider : styles.dividerFull} />

        <Pressable
          onPress={onLogout}
          style={[
            styles.logoutButton,
            collapsed ? styles.logoutCollapsed : styles.logoutExpanded,
          ]}
        >
          <Ionicons name="log-out-outline" size={22} color="#9E3B33" />
          {!collapsed && <Text style={styles.logoutText}>Log out</Text>}
        </Pressable>

        <View style={collapsed ? styles.divider : styles.dividerFull} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    backgroundColor: '#F3ECDC',
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    borderRightWidth: 1,
    borderColor: '#E2D8C5',
    shadowColor: '#2C1E12',
    shadowOffset: { width: 3, height: 0 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 6,
    justifyContent: 'space-between',
    zIndex: 20,
  },
  logoContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  logoExpanded: {
    width: 140,
    height: 76,
  },
  logoCollapsed: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  logoFallbackBadge: {
    backgroundColor: '#EAE0CC',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  logoFallbackText: {
    color: '#4A3525',
    fontWeight: '800',
    fontSize: 15,
  },
  collapsedHeaderGroup: {
    alignItems: 'center',
    gap: 10,
  },
  expandedHeaderGroup: {
    paddingHorizontal: 14,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 10,
  },
  avatarRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: '#9E3B33',
    backgroundColor: '#E7EEF4',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  greetingBox: {
    flex: 1,
  },
  helloText: {
    fontSize: 13,
    color: '#5C4738',
  },
  teacherNameText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#4A3525',
  },
  bellButton: {
    position: 'relative',
    padding: 4,
  },
  badge: {
    position: 'absolute',
    top: 1,
    right: 1,
    backgroundColor: '#D93829',
    borderRadius: 8,
    minWidth: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
  divider: {
    width: 38,
    height: 1,
    backgroundColor: '#D8CEBC',
  },
  dividerFull: {
    width: '100%',
    height: 1,
    backgroundColor: '#D8CEBC',
  },
  navList: {
    flex: 1,
    justifyContent: 'center',
    gap: 8,
  },
  navItemBase: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  navItemCollapsed: {
    alignSelf: 'center',
    width: 46,
    height: 46,
    borderRadius: 15,
    justifyContent: 'center',
  },
  navItemCollapsedActive: {
    backgroundColor: '#9E3B33',
  },
  navItemExpanded: {
    marginRight: 14,
    paddingVertical: 11,
    paddingLeft: 20,
    paddingRight: 16,
    borderTopRightRadius: 24,
    borderBottomRightRadius: 24,
  },
  navItemExpandedActive: {
    backgroundColor: '#9E3B33',
  },
  iconSlot: {
    width: 26,
    alignItems: 'center',
  },
  navLabel: {
    marginLeft: 12,
    fontSize: 15,
    fontWeight: '700',
  },
  navLabelActive: {
    color: '#FFFFFF',
  },
  navLabelInactive: {
    color: '#4A3525',
  },
  footer: {
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  dateText: {
    alignSelf: 'flex-start',
    fontSize: 12,
    color: '#6E5A4B',
    marginBottom: 8,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  logoutCollapsed: {
    justifyContent: 'center',
  },
  logoutExpanded: {
    alignSelf: 'flex-start',
    paddingLeft: 6,
    gap: 12,
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#4A3525',
  },
});