// mobile/src/components/NotificationsScreen.tsx
// Notifications in the café style (Notifications canvas). Used by both the student and the teacher app.
//   - back button, "Notifications" + a handwritten "3 new since you last checked" / "you're all caught up",
//     and a "Mark all read" pill
//   - Today / Earlier as small chalkboard labels
//   - one paper slip per notification: coloured round icon, a small coloured kind label (NEW QUEST, REDO…),
//     title, message, time; unread slips are brighter with a red dot
//   - tap: marks it read (instantly) and opens what it is about
// Sizes scale with the phone width; all motion runs on the native driver.
import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, SectionList, Image, Pressable, RefreshControl, StyleSheet, useWindowDimensions, Platform,
} from 'react-native';
import type { ComponentProps } from 'react';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getAllNotifications, markNotificationRead, markAllNotificationsRead } from '../api/notifications';
import { getMyProgress } from '../api/assignments';
import { Notification } from '../types/notifications';
import CafeLoader, { CAFE_BG } from './CafeLoader';
import { FadeIn, PressableScale, Pop } from './Motion';
import { COLORS, FONT } from '../theme/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
const MAX_CONTENT_W = 560;

/** Look of each kind of notification: icon, colour, small label. */
function kindOf(n: Notification): { icon: IconName; color: string; tag: string } {
  switch (n.notification_type) {
    case 'quest_assigned':
      return { icon: 'receipt-outline', color: COLORS.red, tag: 'NEW QUEST' };
    case 'new_submission':
      return { icon: 'camera-outline', color: COLORS.green, tag: 'NEW SUBMISSION' };
    case 'student_enrolled':
      return { icon: 'person-add-outline', color: COLORS.label, tag: 'NEW STUDENT' };
    case 'submission_feedback':
      if (/reward|badge|point/i.test(n.title)) return { icon: 'ribbon-outline', color: COLORS.goldDark, tag: 'REWARDS' };
      if (/resubmit|redo/i.test(n.title)) return { icon: 'refresh', color: COLORS.red, tag: 'REDO' };
      return { icon: 'school-outline', color: COLORS.blue, tag: 'TEACHER FEEDBACK' };
    default:
      return { icon: 'notifications-outline', color: COLORS.label, tag: 'NOTICE' };
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function timeLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMin = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (d.getTime() >= startOfDay(now)) return time;
  if (d.getTime() >= startOfDay(now) - 86400000) return `Yesterday · ${time}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()} · ${time}`;
}

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.22));
  const s = (v: number) => Math.round(v * k);
  const pad = s(16);

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await getAllNotifications();
      setNotifications([...data].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not load your notifications.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function handleRefresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  // Open the screen the notification is about (teacher and student share this list; the type says whose it is)
  async function openTarget(item: Notification) {
    const id = item.related_id;
    try {
      switch (item.notification_type) {
        case 'new_submission': // teacher: review that submission
          if (id) router.push(`/(teacher)/submission/${id}` as any);
          break;
        case 'student_enrolled': // teacher: the class that got a new student
          if (id) router.push(`/(teacher)/class/${id}` as any);
          break;
        case 'submission_feedback': // student: that submission's detail (feedback, stars, redo)
          router.push((id ? `/(student)/submission/${id}` : '/(student)/(tabs)/submissions') as any);
          break;
        case 'quest_assigned': { // student: related_id is the assignment; the overview needs the progress id
          const progress = (await getMyProgress()).find((p) => p.quest_assignment === id);
          router.push((progress ? `/(student)/quest/${progress.id}/overview` : '/(student)/(tabs)/quests') as any);
          break;
        }
      }
    } catch {
      // the notification is still marked read; stay here
    }
  }

  async function handleTap(item: Notification) {
    openTarget(item);
    if (item.is_read) return;
    setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
    try {
      await markNotificationRead(item.id);
    } catch {
      setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: false } : n)));
    }
  }

  async function handleMarkAllRead() {
    const previous = notifications;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await markAllNotificationsRead();
    } catch {
      setNotifications(previous);
    }
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const sections = useMemo(() => {
    const todayStart = startOfDay(new Date());
    const today = notifications.filter((n) => new Date(n.created_at).getTime() >= todayStart);
    const earlier = notifications.filter((n) => new Date(n.created_at).getTime() < todayStart);
    const out: { title: string; data: Notification[] }[] = [];
    if (today.length) out.push({ title: 'Today', data: today });
    if (earlier.length) out.push({ title: 'Earlier', data: earlier });
    return out;
  }, [notifications]);

  if (isLoading) return <CafeLoader />;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/' as any));

  return (
    <View style={styles.screen}>
      {/* fixed café background */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Image source={CAFE_BG} resizeMode="cover" style={{ width: winW, height: winH }} fadeDuration={0} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(36,22,14,0.68)' }]} />
      </View>

      {/* header */}
      <View style={{ paddingTop: insets.top + s(8), alignItems: 'center' }}>
        <View style={[styles.row, { width: contentW, paddingHorizontal: pad, gap: s(12) }]}>
          <PressableScale
            onPress={goBack}
            scaleTo={0.9}
            style={[styles.backBtn, { width: Math.max(44, s(44)), height: Math.max(44, s(44)), borderRadius: Math.max(22, s(22)) }]}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={s(22)} color={COLORS.ink} />
          </PressableScale>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.title, { fontSize: s(26) }]} numberOfLines={1} adjustsFontSizeToFit>Notifications</Text>
            <Text style={[styles.subtitle, { fontSize: s(18), lineHeight: s(21) }]} numberOfLines={1}>
              {unreadCount ? `${unreadCount} new since you last checked` : 'you’re all caught up'}
            </Text>
          </View>
          <PressableScale
            onPress={handleMarkAllRead}
            disabled={unreadCount === 0}
            scaleTo={unreadCount ? 0.94 : 1}
            style={[styles.readAll, { minHeight: 44, paddingHorizontal: s(12) }, unreadCount === 0 && { opacity: 0.4 }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: unreadCount === 0 }}
          >
            <Text style={[styles.readAllText, { fontSize: s(13) }]}>Mark all read</Text>
          </PressableScale>
        </View>
      </View>

      <SectionList
        style={{ flex: 1 }}
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} />}
        contentContainerStyle={[
          { width: contentW, alignSelf: 'center', paddingHorizontal: pad, paddingTop: s(18), paddingBottom: insets.bottom + s(28) },
          sections.length === 0 && { flexGrow: 1, justifyContent: 'center' },
        ]}
        ListHeaderComponent={error ? (
          <View style={[styles.errorBox, { marginBottom: s(12) }]}><Text style={[styles.errorText, { fontSize: s(13) }]}>{error}</Text></View>
        ) : null}
        ListEmptyComponent={(
          <FadeIn style={[styles.emptyBoard, { padding: s(20), borderWidth: s(6), marginBottom: s(60) }]}>
            <Ionicons name="notifications-outline" size={s(32)} color={COLORS.goldLight} />
            <Text style={[styles.emptyTitle, { fontSize: s(28) }]}>Nothing yet</Text>
            <Text style={[styles.emptySub, { fontSize: s(14), lineHeight: s(20) }]}>New quests, feedback and rewards will show up here.</Text>
          </FadeIn>
        )}
        renderSectionHeader={({ section }) => (
          <View style={[styles.dayLabel, { marginTop: section.title === 'Earlier' && sections.length > 1 ? s(8) : 0, marginBottom: s(10), paddingHorizontal: s(12) }]}>
            <Text style={[styles.dayText, { fontSize: s(21), lineHeight: s(26) }]}>{section.title}</Text>
          </View>
        )}
        renderItem={({ item, index }) => {
          const kind = kindOf(item);
          const unread = !item.is_read;
          return (
            <FadeIn delay={Math.min(index, 6) * 50} style={{ marginBottom: s(10) }}>
              <PressableScale
                onPress={() => handleTap(item)}
                scaleTo={0.98}
                accessibilityRole="button"
                accessibilityLabel={`${unread ? 'Unread. ' : ''}${kind.tag.toLowerCase()}. ${item.title}. ${item.message}`}
                style={[styles.card, { padding: s(12), gap: s(12), backgroundColor: unread ? COLORS.paper : '#E9DCC3' }]}
              >
                <View style={[styles.icon, { width: s(40), height: s(40), borderRadius: s(20), backgroundColor: kind.color }]}>
                  <Ionicons name={kind.icon} size={s(20)} color={COLORS.paper} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.tag, { fontSize: s(11), color: kind.color }]} numberOfLines={1}>{kind.tag}</Text>
                  <Text style={[styles.cardTitle, { fontSize: s(15), lineHeight: s(20), fontFamily: unread ? FONT.heavy : FONT.bold }]}>{item.title}</Text>
                  {item.message ? (
                    <Text style={[styles.message, { fontSize: s(14), lineHeight: s(20) }]}>{item.message}</Text>
                  ) : null}
                  <Text style={[styles.when, { fontSize: s(12), marginTop: s(3) }]}>{timeLabel(item.created_at)}</Text>
                </View>
                {unread ? (
                  <Pop>
                    <View style={[styles.dot, { width: s(12), height: s(12), borderRadius: s(6), marginTop: s(4) }]} accessibilityLabel="Unread" />
                  </Pop>
                ) : null}
              </PressableScale>
            </FadeIn>
          );
        }}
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
  screen: { flex: 1, backgroundColor: COLORS.woodDark },
  row: { flexDirection: 'row', alignItems: 'center' },
  backBtn: { backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', ...shadow(0.3, 4, 2, 4) },
  title: { fontFamily: FONT.display, color: COLORS.paper },
  subtitle: { fontFamily: FONT.chalk, color: COLORS.goldLight },
  readAll: { borderRadius: 999, borderWidth: 2, borderColor: COLORS.goldLight, alignItems: 'center', justifyContent: 'center' },
  readAllText: { fontFamily: FONT.heavy, color: COLORS.goldLight, includeFontPadding: false },

  errorBox: { backgroundColor: COLORS.paper, borderRadius: 8, padding: 10, borderLeftWidth: 4, borderLeftColor: COLORS.red },
  errorText: { fontFamily: FONT.bold, color: COLORS.redLabel },

  dayLabel: {
    alignSelf: 'flex-start', backgroundColor: COLORS.chalkboard, borderWidth: 3, borderColor: COLORS.woodFrame, borderRadius: 6,
    transform: [{ rotate: '-1.5deg' }],
  },
  dayText: { fontFamily: FONT.chalk, color: COLORS.chalk, includeFontPadding: false },

  card: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 4, ...shadow(0.4, 10, 6, 6) },
  icon: { alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFFDF7' },
  tag: { fontFamily: FONT.heavy, letterSpacing: 1.2 },
  cardTitle: { color: COLORS.ink, marginTop: 2 },
  message: { fontFamily: FONT.body, color: COLORS.body, marginTop: 1 },
  when: { fontFamily: FONT.bold, color: COLORS.label },
  dot: { backgroundColor: COLORS.red, borderWidth: 3, borderColor: '#F6D9D2' },

  emptyBoard: { alignItems: 'center', gap: 8, borderRadius: 10, backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, ...shadow(0.35, 10, 6, 7) },
  emptyTitle: { fontFamily: FONT.chalk, color: COLORS.goldLight, textAlign: 'center' },
  emptySub: { fontFamily: FONT.body, color: COLORS.chalkMuted, textAlign: 'center' },
});