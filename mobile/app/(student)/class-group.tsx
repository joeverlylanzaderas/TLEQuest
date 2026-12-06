// mobile/app/(student)/class-group.tsx
// "My class and group" in the café style (same pieces as Home's Kitchen crew):
//   - back button, class name, handwritten "teacher · N students"
//   - more than one class: wooden sign chips to switch
//   - my group: a pinned paper ticket with every member (leader stamp, "you")
//   - classmates: a corkboard of pinned polaroids (tap one for their card), "+N more" when there are many
//   - "Join another class"
// Sizes scale with the phone width; all motion runs on the native driver.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, Image, ScrollView, Modal, Pressable, RefreshControl, StyleSheet, Animated, Easing, useWindowDimensions, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, Pattern, Circle, Rect } from 'react-native-svg';
import { useAuth } from '../../src/context/AuthContext';
import { getClassEnrollments, getClassGroups } from '../../src/api/classrooms';
import { ClassEnrollment, Group } from '../../src/types/classrooms';
import { refreshClasses, selectClass, useClassScope } from '../../src/utils/selectedClass';
import { Avatar, prefetchAvatars } from '../../src/components/Avatar';
import { FadeIn, PressableScale, Pop, motionReduced } from '../../src/components/Motion';
import CafeLoader, { CAFE_BG } from '../../src/components/CafeLoader';
import { COLORS, FONT, AVATAR_PALETTE } from '../../src/theme/theme';

const MAX_CONTENT_W = 560;
const PIN_COLORS = [COLORS.red, COLORS.goldLight, COLORS.blue, COLORS.green, COLORS.gold];
const TILTS = ['-4deg', '3deg', '-2deg', '4deg', '-3deg', '2deg', '-1deg'];
const MAX_TILES = 11; // then a "+N more" polaroid

const shadow = (o: number, r: number, y: number, e: number) =>
  Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: o, shadowRadius: r, shadowOffset: { width: 0, height: y } },
    default: { elevation: e },
  }) as object;

function CorkDots() {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Defs>
        <Pattern id="cgCork" width="7" height="7" patternUnits="userSpaceOnUse">
          <Circle cx="3.5" cy="3.5" r="1.1" fill="rgba(90,55,25,0.28)" />
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#cgCork)" />
    </Svg>
  );
}

function Sign({ children, size, tilt = '-1.5deg' }: { children: React.ReactNode; size: number; tilt?: string }) {
  return (
    <View style={[styles.sign, { paddingHorizontal: Math.round(size * 0.65), paddingVertical: Math.round(size * 0.3), gap: Math.round(size * 0.5), transform: [{ rotate: tilt }] }]}>
      <View style={styles.nail} />
      <Text style={[styles.signText, { fontSize: size }]} accessibilityRole="header">{children}</Text>
      <View style={styles.nail} />
    </View>
  );
}

export default function ClassAndGroupScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const scope = useClassScope();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const contentW = Math.min(winW, MAX_CONTENT_W);
  const k = Math.max(0.82, Math.min(contentW / 390, 1.22));
  const s = (v: number) => Math.round(v * k);
  const pad = s(16);

  const [classmates, setClassmates] = useState<ClassEnrollment[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<{ c: ClassEnrollment; i: number } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const loadedFor = useRef<number | null>(null);

  useEffect(() => {
    prefetchAvatars([
      ...classmates.map((c) => c.student.profile_picture),
      ...groups.flatMap((g) => g.members.map((m) => m.student.profile_picture)),
    ]);
  }, [classmates, groups]);

  const loadClass = useCallback(async (classId: number | null) => {
    if (classId === null) {
      setClassmates([]);
      setGroups([]);
      loadedFor.current = null;
      return;
    }
    const [enrollments, groupsData] = await Promise.all([getClassEnrollments(classId), getClassGroups(classId)]);
    loadedFor.current = classId;
    setClassmates(enrollments);
    setGroups(groupsData);
  }, []);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setError('');
    try {
      const snap = await refreshClasses(user.id);
      await loadClass(snap.selectedId);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Could not load your class. Pull down to try again.');
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, loadClass]);

  useFocusEffect(useCallback(() => { loadAll(); }, [loadAll]));

  // Switching class: only reload that class
  useEffect(() => {
    if (!isLoading && scope.selectedId !== loadedFor.current) {
      setShowAll(false);
      loadClass(scope.selectedId).catch(() => {});
    }
  }, [scope.selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleRefresh() {
    setIsRefreshing(true);
    await loadAll();
    setIsRefreshing(false);
  }

  const cls = scope.classes.find((c) => c.id === scope.selectedId) || null;
  const myGroup = groups.find((g) => g.members.some((m) => m.student.id === user?.id)) || null;
  const groupIds = new Set((myGroup?.members ?? []).map((m) => m.student.id));
  // Classmates = everyone else in the class, not counting you or your group mates
  const others = classmates.filter((c) => c.student.id !== user?.id && !groupIds.has(c.student.id));
  const visible = showAll || others.length <= MAX_TILES + 1 ? others : others.slice(0, MAX_TILES);
  const hiddenCount = others.length - visible.length;

  const groupNumberOf = (studentId: number): number | null => {
    const g = groups.find((gr) => gr.members.some((m) => m.student.id === studentId));
    return g ? g.group_number : null;
  };
  const fullName = (p: ClassEnrollment['student']) => [p.first_name, p.last_name].filter(Boolean).join(' ') || p.username;
  const shortName = (p: ClassEnrollment['student']) => p.first_name || p.username;
  const goBack = () => (router.canGoBack() ? router.back() : router.navigate('/(student)/(tabs)/home' as any));

  // polaroid grid: 4 across on phones, 6 on tablets
  const cols = contentW >= 500 ? 6 : 4;
  const corkInner = contentW - pad * 2 - s(7) * 2 - s(12) * 2;
  const gap = s(10);
  const tileW = Math.floor((corkInner - gap * (cols - 1)) / cols);

  // classmate card pop
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!picked) return;
    if (motionReduced()) { pop.setValue(1); return; }
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 7, tension: 120, useNativeDriver: true }).start();
  }, [picked, pop]);
  const closeCard = () => {
    if (motionReduced()) { setPicked(null); return; }
    Animated.timing(pop, { toValue: 0, duration: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => setPicked(null));
  };

  const background = (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image source={CAFE_BG} resizeMode="cover" style={{ width: winW, height: winH }} fadeDuration={0} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(36,22,14,0.68)' }]} />
    </View>
  );

  if (isLoading) return <CafeLoader />;

  const myGroupLabel = myGroup
    ? (myGroup.group_name ? `Group ${myGroup.group_number} · ${myGroup.group_name}` : `Group ${myGroup.group_number}`)
    : '';

  return (
    <View style={styles.screen}>
      {background}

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
            <Text style={[styles.title, { fontSize: s(26) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {cls ? cls.class_name : 'My class and group'}
            </Text>
            {cls ? (
              <Text style={[styles.subtitle, { fontSize: s(18), lineHeight: s(21) }]} numberOfLines={1}>
                {cls.teacher ? `${cls.teacher.name || cls.teacher.username} · ` : ''}{cls.student_count} student{cls.student_count === 1 ? '' : 's'}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ alignItems: 'center', paddingTop: s(16), paddingBottom: insets.bottom + s(32) }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={COLORS.goldLight} colors={[COLORS.red]} />}
      >
        <View style={{ width: contentW, paddingHorizontal: pad, gap: s(20) }}>
          {error ? (
            <View style={styles.errorBox}><Text style={[styles.errorText, { fontSize: s(13) }]}>{error}</Text></View>
          ) : null}

          {scope.classes.length === 0 ? (
            <FadeIn style={[styles.board, { padding: s(20), borderWidth: s(6), gap: s(8) }]}>
              <Ionicons name="school-outline" size={s(34)} color={COLORS.goldLight} />
              <Text style={[styles.boardTitle, { fontSize: s(30) }]}>No class yet</Text>
              <Text style={[styles.boardSub, { fontSize: s(14), lineHeight: s(20) }]}>Ask your teacher for the invite code, then join your class.</Text>
              <PressableScale
                onPress={() => router.push('/(student)/join-class' as any)}
                style={[styles.btn, styles.btnRed, { minHeight: Math.max(48, s(50)), paddingHorizontal: s(24), marginTop: s(8) }]}
                accessibilityRole="button"
              >
                <Text style={[styles.btnText, { fontSize: s(15), color: COLORS.paper }]}>Join a class</Text>
              </PressableScale>
            </FadeIn>
          ) : (
            <>
              {/* class switcher */}
              {scope.classes.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: s(8), paddingVertical: 4 }} style={{ marginHorizontal: -pad }}>
                  <View style={{ width: pad - s(8) }} />
                  {scope.classes.map((c) => {
                    const on = c.id === scope.selectedId;
                    return (
                      <PressableScale
                        key={c.id}
                        onPress={() => selectClass(c.id)}
                        style={[styles.chip, on && styles.chipOn, { minHeight: 44, paddingHorizontal: s(14) }]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={[styles.chipText, { fontSize: s(14), color: on ? COLORS.paper : COLORS.chalk }]} numberOfLines={1}>{c.class_name}</Text>
                      </PressableScale>
                    );
                  })}
                  <View style={{ width: pad - s(8) }} />
                </ScrollView>
              ) : null}

              {/* my group */}
              <FadeIn>
                <View style={{ alignItems: 'flex-start' }}><Sign size={s(19)}>My group</Sign></View>
                <View style={[styles.ticket, { marginTop: s(16), paddingHorizontal: s(14), paddingTop: s(18), paddingBottom: s(10) }]}>
                  <View style={[styles.pin, { width: s(16), height: s(16), borderRadius: s(8), marginLeft: -s(8), backgroundColor: COLORS.green }]} />
                  {myGroup ? (
                    <>
                      <Text style={[styles.groupLabel, { fontSize: s(11) }]} numberOfLines={1}>
                        MY GROUP · {myGroup.members.length} {myGroup.members.length === 1 ? 'MEMBER' : 'MEMBERS'}
                      </Text>
                      <Text style={[styles.groupName, { fontSize: s(21), lineHeight: s(26) }]} numberOfLines={2}>{myGroupLabel}</Text>
                      <View style={{ marginTop: s(8) }}>
                        {myGroup.members.map((m, i) => {
                          const isMe = m.student.id === user?.id;
                          const isLeader = myGroup.leader?.id === m.student.id;
                          return (
                            <View key={m.id} style={[styles.member, { minHeight: s(54), gap: s(12) }, i > 0 && styles.memberLine]}>
                              <Avatar
                                picture={m.student.profile_picture}
                                name={fullName(m.student)}
                                size={s(38)}
                                color={AVATAR_PALETTE[i % AVATAR_PALETTE.length]}
                              />
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[styles.memberName, { fontSize: s(15) }]} numberOfLines={1}>
                                  {fullName(m.student)}{isMe ? ' (you)' : ''}
                                </Text>
                                {m.member_role ? <Text style={[styles.memberRole, { fontSize: s(13) }]} numberOfLines={1}>{m.member_role}</Text> : null}
                              </View>
                              {isLeader ? (
                                <View style={styles.stamp}><Text style={[styles.stampText, { fontSize: s(11) }]}>LEADER</Text></View>
                              ) : null}
                            </View>
                          );
                        })}
                      </View>
                    </>
                  ) : (
                    <View style={{ alignItems: 'center', gap: s(4), paddingVertical: s(8) }}>
                      <Text style={[styles.groupLabel, { fontSize: s(11) }]}>MY GROUP</Text>
                      <Text style={[styles.groupName, { fontSize: s(21) }]}>No group yet</Text>
                      <Text style={[styles.memberRole, { fontSize: s(14), textAlign: 'center' }]}>Your teacher will put you in a group. It will show up here.</Text>
                    </View>
                  )}
                </View>
              </FadeIn>

              {/* classmates */}
              <FadeIn delay={100}>
                <View style={[styles.row, { justifyContent: 'space-between' }]}>
                  <Sign size={s(19)} tilt="1deg">Classmates</Sign>
                  <Text style={[styles.chalkNote, { fontSize: s(18) }]}>{others.length} in class</Text>
                </View>
                <View style={[styles.cork, { marginTop: s(16), borderWidth: s(7), paddingHorizontal: s(12), paddingTop: s(20), paddingBottom: s(16) }]}>
                  <CorkDots />
                  {others.length === 0 ? (
                    <View style={[styles.tapeLabel, { paddingHorizontal: s(12) }]}>
                      <Text style={[styles.tapeText, { fontSize: s(20) }]}>No classmates yet.</Text>
                    </View>
                  ) : (
                    <View style={[styles.grid, { columnGap: gap, rowGap: s(16) }]}>
                      {visible.map((c, i) => (
                        <FadeIn key={c.id} delay={Math.min(i, 12) * 35} distance={8}>
                          <PressableScale
                            onPress={() => setPicked({ c, i })}
                            scaleTo={0.93}
                            style={[styles.polaroid, { width: tileW, padding: s(4), paddingBottom: s(3), transform: [{ rotate: TILTS[i % TILTS.length] }] }]}
                            accessibilityRole="button"
                            accessibilityLabel={`Classmate ${fullName(c.student)}`}
                          >
                            <View style={[styles.polaroidPin, { backgroundColor: PIN_COLORS[i % PIN_COLORS.length], width: s(12), height: s(12), borderRadius: s(6), top: -s(6), marginLeft: -s(6) }]} />
                            <Avatar
                              picture={c.student.profile_picture}
                              name={fullName(c.student)}
                              size={tileW - s(8)}
                              color={AVATAR_PALETTE[i % AVATAR_PALETTE.length]}
                              style={{ borderRadius: 1 }}
                            />
                            <Text style={[styles.polaroidName, { fontSize: s(16) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                              {shortName(c.student)}
                            </Text>
                          </PressableScale>
                        </FadeIn>
                      ))}
                      {hiddenCount > 0 ? (
                        <PressableScale
                          onPress={() => setShowAll(true)}
                          scaleTo={0.93}
                          style={[styles.polaroid, styles.more, { width: tileW, height: tileW + s(26), transform: [{ rotate: '2deg' }] }]}
                          accessibilityRole="button"
                          accessibilityLabel={`Show ${hiddenCount} more classmates`}
                        >
                          <Text style={[styles.moreNum, { fontSize: s(28) }]}>+{hiddenCount}</Text>
                          <Text style={[styles.polaroidName, { fontSize: s(16) }]}>more</Text>
                        </PressableScale>
                      ) : null}
                    </View>
                  )}
                  {showAll && others.length > MAX_TILES + 1 ? (
                    <Pressable onPress={() => setShowAll(false)} style={[styles.tapeLabel, { alignSelf: 'center', marginTop: s(16), paddingHorizontal: s(12), minHeight: 36, justifyContent: 'center' }]} accessibilityRole="button">
                      <Text style={[styles.tapeText, { fontSize: s(18) }]}>Show less</Text>
                    </Pressable>
                  ) : null}
                </View>
              </FadeIn>

              <FadeIn delay={160}>
                <PressableScale
                  onPress={() => router.push('/(student)/join-class' as any)}
                  style={[styles.btn, styles.btnOutline, { minHeight: Math.max(48, s(52)) }]}
                  accessibilityRole="button"
                >
                  <Ionicons name="add" size={s(20)} color={COLORS.goldLight} />
                  <Text style={[styles.btnText, { fontSize: s(15), color: COLORS.goldLight }]}>Join another class</Text>
                </PressableScale>
              </FadeIn>
            </>
          )}
        </View>
      </ScrollView>

      {/* classmate card */}
      <Modal visible={picked !== null} transparent animationType="none" statusBarTranslucent onRequestClose={closeCard}>
        <Animated.View style={[styles.overlay, { opacity: pop }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeCard} accessibilityLabel="Close" />
          {picked ? (() => {
            const p = picked.c.student;
            const gNo = groupNumberOf(p.id);
            return (
              <Animated.View
                style={[styles.card, { width: Math.min(contentW - s(48), 320), paddingHorizontal: s(18), paddingBottom: s(18), paddingTop: s(14) },
                  { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }, { rotate: '-1deg' }] }]}
              >
                <View style={[styles.pin, { width: s(18), height: s(18), borderRadius: s(9), marginLeft: -s(9) }]} />
                <Pop style={[styles.cardPhoto, { padding: s(6), paddingBottom: s(18), transform: [{ rotate: '2deg' }] }]}>
                  <Avatar picture={p.profile_picture} name={fullName(p)} size={s(120)} color={AVATAR_PALETTE[picked.i % AVATAR_PALETTE.length]} style={{ borderRadius: 2 }} />
                </Pop>
                <Text style={[styles.cardName, { fontSize: s(22), lineHeight: s(27), marginTop: s(12) }]} numberOfLines={2}>{fullName(p)}</Text>
                <Text style={[styles.cardUser, { fontSize: s(20) }]}>@{p.username}</Text>
                <View style={[styles.row, { flexWrap: 'wrap', justifyContent: 'center', gap: s(8), marginTop: s(12) }]}>
                  <View style={[styles.pill, { backgroundColor: gNo !== null ? COLORS.goldLight : COLORS.paperInset }]}>
                    <Ionicons name="people" size={s(13)} color={COLORS.ink} />
                    <Text style={[styles.pillText, { fontSize: s(12) }]}>{gNo !== null ? `Group ${gNo}` : 'No group yet'}</Text>
                  </View>
                  {p.section && p.section.trim() ? (
                    <View style={[styles.pill, { backgroundColor: COLORS.paperInset }]}>
                      <Ionicons name="school" size={s(13)} color={COLORS.ink} />
                      <Text style={[styles.pillText, { fontSize: s(12) }]}>{p.section}</Text>
                    </View>
                  ) : null}
                </View>
                <PressableScale
                  onPress={closeCard}
                  containerStyle={{ alignSelf: 'stretch' }}
                  style={[styles.btn, styles.btnRed, { minHeight: 48, marginTop: s(16) }]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.btnText, { fontSize: s(15), color: COLORS.paper }]}>Close</Text>
                </PressableScale>
              </Animated.View>
            );
          })() : null}
        </Animated.View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.woodDark },
  row: { flexDirection: 'row', alignItems: 'center' },
  backBtn: { backgroundColor: COLORS.paper, alignItems: 'center', justifyContent: 'center', ...shadow(0.3, 4, 2, 4) },
  title: { fontFamily: FONT.display, color: COLORS.paper },
  subtitle: { fontFamily: FONT.chalk, color: COLORS.goldLight },

  errorBox: { backgroundColor: COLORS.paper, borderRadius: 8, padding: 10, borderLeftWidth: 4, borderLeftColor: COLORS.red },
  errorText: { fontFamily: FONT.bold, color: COLORS.redLabel },

  sign: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.woodSign, borderWidth: 3, borderColor: COLORS.woodSignEdge,
    borderRadius: 6, borderBottomWidth: 6, borderBottomColor: '#2B1A10',
  },
  nail: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#D9B98C' },
  signText: { fontFamily: FONT.display, color: COLORS.paper },
  chalkNote: { flexShrink: 1, marginLeft: 10, fontFamily: FONT.chalk, color: COLORS.goldLight },

  chip: { borderRadius: 999, borderWidth: 2, borderColor: COLORS.woodFrame, backgroundColor: COLORS.chalkboard, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: COLORS.red, borderColor: COLORS.paper },
  chipText: { fontFamily: FONT.heavy, includeFontPadding: false },

  ticket: { backgroundColor: COLORS.paper, borderRadius: 4, transform: [{ rotate: '-0.6deg' }], ...shadow(0.45, 12, 8, 8) },
  pin: { position: 'absolute', top: -8, left: '50%', backgroundColor: COLORS.red, borderBottomWidth: 3, borderBottomColor: 'rgba(0,0,0,0.3)', zIndex: 2 },
  groupLabel: { fontFamily: FONT.heavy, letterSpacing: 1.4, color: COLORS.green },
  groupName: { fontFamily: FONT.display, color: COLORS.ink, marginTop: 2 },
  member: { flexDirection: 'row', alignItems: 'center' },
  memberLine: { borderTopWidth: 2, borderStyle: 'dashed', borderTopColor: COLORS.divider },
  memberName: { fontFamily: FONT.heavy, color: COLORS.ink },
  memberRole: { fontFamily: FONT.body, color: COLORS.muted },
  stamp: { borderWidth: 2, borderColor: COLORS.red, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, transform: [{ rotate: '-8deg' }] },
  stampText: { fontFamily: FONT.heavy, letterSpacing: 1.2, color: COLORS.red, includeFontPadding: false },

  cork: { backgroundColor: COLORS.cork, borderColor: COLORS.woodFrame, borderRadius: 8, ...shadow(0.45, 12, 8, 8) },
  tapeLabel: { alignSelf: 'flex-start', backgroundColor: 'rgba(243,230,204,0.92)', transform: [{ rotate: '-2deg' }] },
  tapeText: { fontFamily: FONT.chalk, color: COLORS.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  polaroid: { backgroundColor: '#FFFDF7', alignItems: 'center', ...shadow(0.35, 4, 4, 4) },
  polaroidPin: { position: 'absolute', left: '50%', zIndex: 2, borderBottomWidth: 2, borderBottomColor: 'rgba(0,0,0,0.3)' },
  polaroidName: { fontFamily: FONT.chalk, color: COLORS.ink, marginTop: 2, maxWidth: '100%' },
  more: { justifyContent: 'center', backgroundColor: COLORS.paperInset },
  moreNum: { fontFamily: FONT.display, color: COLORS.red },

  board: { alignItems: 'center', borderRadius: 10, backgroundColor: COLORS.chalkboard, borderColor: COLORS.woodFrame, ...shadow(0.35, 10, 6, 7) },
  boardTitle: { fontFamily: FONT.chalk, color: COLORS.goldLight, textAlign: 'center' },
  boardSub: { fontFamily: FONT.body, color: COLORS.chalkMuted, textAlign: 'center' },

  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10 },
  btnText: { fontFamily: FONT.heavy, includeFontPadding: false },
  btnRed: { backgroundColor: COLORS.red, borderBottomWidth: 4, borderBottomColor: COLORS.redShadow },
  btnOutline: { borderWidth: 2, borderColor: COLORS.goldLight, backgroundColor: 'rgba(43,33,24,0.45)' },

  overlay: { flex: 1, backgroundColor: 'rgba(20,12,8,0.62)', alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: COLORS.paper, borderRadius: 6, alignItems: 'center', ...shadow(0.45, 18, 10, 14) },
  cardPhoto: { backgroundColor: '#FFFDF7', marginTop: 8, ...shadow(0.35, 6, 4, 5) },
  cardName: { fontFamily: FONT.display, color: COLORS.ink, textAlign: 'center' },
  cardUser: { fontFamily: FONT.chalk, color: COLORS.label },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { fontFamily: FONT.heavy, color: COLORS.ink },
});