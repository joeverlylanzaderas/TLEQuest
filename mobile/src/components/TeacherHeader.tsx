// mobile/src/components/TeacherHeader.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, activeTheme } from '../theme/theme';
import { loadProfile, getCachedProfile, peekSavedProfile } from '../utils/profileStore';
import { getUnreadNotifications } from '../api/notifications';
import { FullUser } from '../types/accounts';
import { useTeacherSidebar } from './TeacherSidebar';

const CREAM = T('#F5EDD8');
const DARK = T('#3A2B1A');
const MUTED = T('#7A5C38');
const TERRACOTTA = activeTheme === 'school' ? '#15366B' : '#9E3B33';

export interface TeacherHeaderClassOption {
  id: number | string;
  label: string;
}

interface TeacherHeaderProps {
  teacherName?: string;
  title?: string;
  subtitle?: string;
  unreadCount?: number;
  notificationsRoute?: string;
  onPressNotifications?: () => void;
  classes?: TeacherHeaderClassOption[];
  selectedClassId?: number | string | 'all';
  onSelectClass?: (id: number | string | 'all') => void;
  showAllOption?: boolean;
}

export default function TeacherHeader({
  teacherName,
  title,
  subtitle,
  unreadCount,
  notificationsRoute = '/(teacher)/notifications',
  onPressNotifications,
  classes = [],
  selectedClassId = 'all',
  onSelectClass,
  showAllOption = true,
}: TeacherHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { toggleSidebar } = useTeacherSidebar();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [profile, setProfile] = useState<FullUser | null>(() => getCachedProfile());
  const [liveUnread, setLiveUnread] = useState<number>(0);

  const fetchHeaderData = useCallback(async () => {
    try {
      const [p, unread] = await Promise.all([
        loadProfile().catch(() => null),
        getUnreadNotifications().catch(() => []),
      ]);
      if (p) setProfile(p);
      setLiveUnread(Array.isArray(unread) ? unread.length : 0);
    } catch {
      // Non-blocking decorative header fetch
    }
  }, []);

  useEffect(() => {
    if (!profile) {
      peekSavedProfile().then((saved) => {
        if (saved) setProfile((cur) => cur ?? saved);
      });
    }
  }, [profile]);

  useFocusEffect(
    useCallback(() => {
      fetchHeaderData();
      const interval = setInterval(fetchHeaderData, 30_000);
      return () => clearInterval(interval);
    }, [fetchHeaderData])
  );

  useEffect(() => {
    fetchHeaderData();
  }, [pathname, fetchHeaderData]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        fetchHeaderData();
      }
    });
    return () => sub.remove();
  }, [fetchHeaderData]);

  const resolvedTeacherName =
    teacherName ||
    profile?.profile.first_name ||
    profile?.username ||
    'Teacher';

  const resolvedUnreadCount =
    typeof unreadCount === 'number' ? unreadCount : liveUnread;

  const selectedClassLabel =
    selectedClassId === 'all'
      ? 'All Classes'
      : classes.find((c) => String(c.id) === String(selectedClassId))?.label ?? 'All Classes';

  const handleNotificationPress = () => {
    if (onPressNotifications) {
      onPressNotifications();
      return;
    }
    router.push({
      pathname: notificationsRoute as any,
      params: { returnTo: pathname },
    });
  };

  return (
    <View style={[styles.wrapper, { paddingTop: Math.max(insets.top, 24) + 22 }]}>
      <View style={styles.headerRow}>
        {/* 4-Bar Sidebar Toggle */}
        <Pressable
          onPress={toggleSidebar}
          style={styles.hamburgerBtn}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Toggle navigation sidebar"
        >
          <View style={styles.hamburgerBar} />
          <View style={styles.hamburgerBar} />
          <View style={styles.hamburgerBar} />
          <View style={styles.hamburgerBar} />
        </Pressable>

        {/* Enlarged Greeting / Page Title */}
        <View style={styles.greetingBox}>
          {title ? (
            <>
              {subtitle ? <Text style={styles.helloText}>{subtitle}</Text> : null}
              <Text style={styles.teacherTitle} numberOfLines={1}>
                {title}
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.helloText}>Hello,</Text>
              <Text style={styles.teacherTitle} numberOfLines={1}>
                {resolvedTeacherName}
              </Text>
            </>
          )}
        </View>

        {/* Class Filter Pill */}
        {classes.length > 0 && onSelectClass ? (
          <Pressable
            onPress={() => setDropdownOpen((prev) => !prev)}
            style={styles.classPillDropdown}
          >
            <Text style={styles.classPillText} numberOfLines={1}>
              {selectedClassLabel}
            </Text>
            <Ionicons
              name={dropdownOpen ? 'chevron-up' : 'chevron-down'}
              size={15}
              color={DARK}
            />
          </Pressable>
        ) : null}

        {/* Notification Bell Button */}
        <Pressable
          onPress={handleNotificationPress}
          style={styles.bellBtn}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Open notifications"
        >
          <Ionicons name="notifications" size={24} color={TERRACOTTA} />
          {resolvedUnreadCount > 0 ? (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>
                {resolvedUnreadCount > 99 ? '99+' : resolvedUnreadCount}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {/* Class Dropdown Menu */}
      {dropdownOpen && classes.length > 0 && onSelectClass ? (
        <View style={styles.dropdownList}>
          {showAllOption ? (
            <Pressable
              onPress={() => {
                onSelectClass('all');
                setDropdownOpen(false);
              }}
              style={[
                styles.dropdownItem,
                selectedClassId === 'all' && styles.dropdownItemActive,
              ]}
            >
              <Text style={styles.dropdownItemText}>All Classes ({classes.length})</Text>
            </Pressable>
          ) : null}

          {classes.map((c) => {
            const active = String(selectedClassId) === String(c.id);
            return (
              <Pressable
                key={String(c.id)}
                onPress={() => {
                  onSelectClass(c.id);
                  setDropdownOpen(false);
                }}
                style={[styles.dropdownItem, active && styles.dropdownItemActive]}
              >
                <Text style={styles.dropdownItemText}>{c.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: CREAM,
    paddingHorizontal: 18,
    paddingBottom: 14,
    zIndex: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hamburgerBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(58, 43, 26, 0.1)',
    justifyContent: 'space-between',
    paddingHorizontal: 9,
    paddingVertical: 10,
    shadowColor: '#2C1E12',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  hamburgerBar: {
    height: 3,
    width: '100%',
    backgroundColor: DARK,
    borderRadius: 2,
  },
  greetingBox: {
    marginRight: 'auto',
    flexShrink: 1,
  },
  helloText: {
    fontSize: 13,
    fontWeight: '600',
    color: MUTED,
    lineHeight: 16,
  },
  teacherTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: DARK,
    lineHeight: 25,
    letterSpacing: -0.3,
  },
  classPillDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(58, 43, 26, 0.15)',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 156,
    gap: 5,
    backgroundColor: '#FFFFFF',
    shadowColor: '#2C1E12',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  classPillText: {
    fontSize: 12,
    color: DARK,
    fontWeight: '700',
    flexShrink: 1,
  },
  bellBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(58, 43, 26, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowColor: '#2C1E12',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  bellBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#D93829',
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  dropdownList: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(58, 43, 26, 0.12)',
    borderRadius: 14,
    marginTop: 10,
    overflow: 'hidden',
    shadowColor: '#2C1E12',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  dropdownItem: {
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  dropdownItemActive: {
    backgroundColor: CREAM,
  },
  dropdownItemText: {
    fontSize: 13,
    color: DARK,
    fontWeight: '700',
  },
});