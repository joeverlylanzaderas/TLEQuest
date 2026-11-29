// mobile/app/(student)/table-guide.tsx
// Table Setting Guide: tap the items on a table setting to learn the names of the wares, utensils and linens,
// browse the glossary, or quiz yourself.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  Animated,
  Easing,
  Image,
  useWindowDimensions,
} from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { T, HEADER_BG, HEADER_TEXT, activeTheme } from '../../src/theme/theme';
import { FadeIn, motionReduced } from '../../src/components/Motion';
import { playSfx, useGameSound } from '../../src/utils/gameSound';
import { IMG, SIZE, CANVAS_W, CANVAS_Y0, CANVAS_H, MAT } from '../../src/constants/tableAssets';

const GOLD = T('#F5B921');
const BROWN = T('#5C2C16');
const ORANGE = T('#EA580C');
const MUTED = T('#8A6A2A');
const GREEN = '#22C55E';
const RED = '#DC2626';

const BG_GRADIENT: [string, string, string] =
  activeTheme === 'school' ? ['#F3F8FF', '#D9E7F8', '#FBF3D6'] : ['#FFF7E0', '#FFE9B5', '#FFD08A'];
const TABLE_COLOR = activeTheme === 'school' ? '#7C8DA0' : '#8B5A36';

// ---------------------------------------------------------------- what each ware is
type Group = 'Dishes' | 'Cutlery' | 'Glassware' | 'Linen & extras';
interface Ware {
  id: string;
  name: string;
  group: Group;
  img: string;
  about: string; // what it is / what it is used for
  place: string; // where it goes
}

const WARES: Ware[] = [
  { id: 'dinner_plate', name: 'Dinner plate', group: 'Dishes', img: 'plate',
    about: 'The largest plate. The main course is served on it.',
    place: 'In the centre of the placemat, about 2 cm (an inch) from the table edge.' },
  { id: 'salad_plate', name: 'Salad plate', group: 'Dishes', img: 'plate',
    about: 'A smaller plate for the salad course. In a casual setting it sits on the dinner plate.',
    place: 'On top of the dinner plate in a casual setting. In a formal setting it sits at the top of the stack, on the soup bowl.' },
  { id: 'charger', name: 'Service plate', group: 'Dishes', img: 'charger',
    about: 'A large decorative plate that frames the setting, also called a charger. It is cleared before the main course is served.',
    place: 'At the bottom of the plate stack, in the centre of the placemat.' },
  { id: 'bread_plate', name: 'Bread plate', group: 'Dishes', img: 'bread',
    about: 'A small plate for bread and butter (also called the B&B plate).',
    place: 'Upper left, above the forks.' },
  { id: 'soup_bowl', name: 'Soup bowl', group: 'Dishes', img: 'bowl',
    about: 'A deep dish for soup. It is brought out with the soup course.',
    place: 'On top of the dinner plate or service plate when soup is served.' },

  { id: 'dinner_fork', name: 'Dinner fork', group: 'Cutlery', img: 'fork',
    about: 'The main fork, also called the meat fork, used for the main course.',
    place: 'Left of the plate, closest to the plate.' },
  { id: 'salad_fork', name: 'Salad fork', group: 'Cutlery', img: 'fork',
    about: 'A smaller fork for the salad course.',
    place: 'Left of the plate, outside the dinner fork. Use cutlery from the outside in.' },
  { id: 'fish_fork', name: 'Fish fork', group: 'Cutlery', img: 'fork',
    about: 'A fork for the fish course.',
    place: 'Left of the plate, between the salad fork and the dinner fork.' },
  { id: 'dessert_fork', name: 'Dessert fork', group: 'Cutlery', img: 'fork',
    about: 'A small fork for cake or pastry.',
    place: 'Above the plate, above the dessert spoon, handle pointing to the left.' },
  { id: 'dinner_knife', name: 'Dinner knife', group: 'Cutlery', img: 'knife',
    about: 'Cuts the main course. In a formal setting it is called the meat knife.',
    place: 'Right of the plate, blade turned toward the plate. In a formal setting the salad knife sits between it and the plate.' },
  { id: 'fish_knife', name: 'Fish knife', group: 'Cutlery', img: 'knife',
    about: 'A knife for the fish course.',
    place: 'Right of the meat knife, blade toward the plate.' },
  { id: 'salad_knife', name: 'Salad knife', group: 'Cutlery', img: 'knife',
    about: 'A smaller knife for the salad course.',
    place: 'Right of the plate, closest to it in a formal setting, blade toward the plate.' },
  { id: 'butter_knife', name: 'Butter knife', group: 'Cutlery', img: 'knife',
    about: 'A small blunt knife for spreading butter on bread.',
    place: 'Resting across the bread plate.' },
  { id: 'soup_spoon', name: 'Soup spoon', group: 'Cutlery', img: 'spoon',
    about: 'A spoon with a round, deep bowl for soup.',
    place: 'On the far right, outside the knives.' },
  { id: 'dessert_spoon', name: 'Dessert spoon', group: 'Cutlery', img: 'spoon',
    about: 'A spoon for dessert.',
    place: 'Above the plate, just below the dessert fork, handle pointing to the right.' },
  { id: 'teaspoon', name: 'Teaspoon', group: 'Cutlery', img: 'spoon',
    about: 'A small spoon for tea or coffee.',
    place: 'Right of the soup spoon, between it and the seafood fork.' },
  { id: 'seafood_fork', name: 'Seafood fork', group: 'Cutlery', img: 'fork',
    about: 'A small, narrow fork for shellfish such as oysters or shrimp. It is the only fork set on the right.',
    place: 'On the far right, outside the spoons.' },

  { id: 'water_glass', name: 'Water glass', group: 'Glassware', img: 'water_glass',
    about: 'The main glass, filled with water. In a formal setting it is a stemmed water goblet.',
    place: 'Upper right, above the knives. It is the first glass in the line.' },
  { id: 'red_wine', name: 'Red wine glass', group: 'Glassware', img: 'glass_red',
    about: 'A glass with a wide bowl for red wine.',
    place: 'To the right of the champagne flute, in the line of glasses.' },
  { id: 'white_wine', name: 'White wine glass', group: 'Glassware', img: 'glass_white',
    about: 'A glass with a narrower bowl for white wine.',
    place: 'Wherever the setting has one, it is just to the right of the water glass or below and to the right of the red wine glass.' },

  { id: 'champagne_flute', name: 'Champagne flute', group: 'Glassware', img: 'champagne_flute',
    about: 'A tall, narrow glass for champagne or sparkling wine.',
    place: 'Just to the right of the water goblet.' },
  { id: 'sherry_glass', name: 'Sherry glass', group: 'Glassware', img: 'glass_white',
    about: 'A small glass for sherry, often served with the soup course.',
    place: 'The last and lowest glass, at the far right of the line of glasses.' },
  { id: 'teacup', name: 'Teacup and saucer', group: 'Dishes', img: 'teacup',
    about: 'A cup on its saucer for tea or coffee, served with or after dessert.',
    place: 'On the far right, beside the seafood fork. It is brought out with the coffee course.' },

  { id: 'napkin', name: 'Napkin', group: 'Linen & extras', img: 'napkin',
    about: 'Protects clothing and is used to wipe the fingers and mouth. It can be folded in many styles.',
    place: 'Left of the plate, under the forks or on the far left outside them. It can also sit on the plate.' },
  { id: 'placemat', name: 'Placemat', group: 'Linen & extras', img: 'mat',
    about: 'Protects the table and marks each guest\'s space, called a cover.',
    place: 'Under the whole place setting, at the edge of the table.' },
  { id: 'salt_shaker', name: 'Salt shaker', group: 'Linen & extras', img: 'salt',
    about: 'Salt for the table. Salt and pepper are passed together, even when only one is asked for.',
    place: 'Above the plate, beside the place card. Shared between guests.' },
  { id: 'pepper_shaker', name: 'Pepper shaker', group: 'Linen & extras', img: 'pepper',
    about: 'Pepper for the table. Do not season food before tasting it.',
    place: 'Beside the salt shaker.' },
  { id: 'place_card', name: 'Place card', group: 'Linen & extras', img: 'placecard',
    about: 'A small folded card with the guest\'s name that shows where they sit.',
    place: 'Above the plate. In a formal setting it sits above the dessert fork and spoon.' },
];
const WARE: Record<string, Ware> = Object.fromEntries(WARES.map((w) => [w.id, w]));

// ---------------------------------------------------------------- table settings
interface SceneItem {
  ware: string;
  x: number; // centre in illustration coordinates
  y: number;
  k?: number; // size (1 = natural)
  rot?: 0 | 90 | -90;
  tag?: [number, number]; // where the number badge sits (default: the centre)
}
interface Scene {
  key: string;
  title: string;
  blurb: string;
  rules: string[];
  items: SceneItem[]; // bottom layer first
}

const SCENES: Scene[] = [
  {
    key: 'basic',
    title: 'Basic',
    blurb: 'The everyday setting: a fork on the napkin, a knife and spoon, and a water glass.',
    rules: [
      'The napkin goes on the left, with the dinner fork resting on it.',
      'The dinner plate sits in the centre.',
      'The knife and spoon go on the right. The knife blade faces the plate.',
      'The water glass sits above the knife.',
    ],
    items: [
      { ware: 'napkin', x: 172, y: 610, k: 0.72 },
      { ware: 'dinner_fork', x: 182, y: 615, k: 0.9 },
      { ware: 'dinner_plate', x: 532, y: 585, k: 0.88, tag: [532, 400] },
      { ware: 'dinner_knife', x: 850, y: 640 },
      { ware: 'soup_spoon', x: 935, y: 640 },
      { ware: 'water_glass', x: 789, y: 262, k: 0.62 },
    ],
  },
  {
    key: 'casual',
    title: 'Casual',
    blurb: 'Adds a salad plate, a soup bowl, a bread plate and a wine glass.',
    rules: [
      'The salad fork and the dinner fork rest on the napkin at the left. Use them from the outside in.',
      'The dinner plate, the salad plate and the soup bowl are stacked in the centre, largest at the bottom.',
      'The knife and soup spoon go on the right.',
      'The bread plate sits at the upper left with the butter knife across it.',
      'The water glass and the wine glass sit at the upper right.',
    ],
    items: [
      { ware: 'bread_plate', x: 268, y: 245, k: 0.8, tag: [268, 160] },
      { ware: 'butter_knife', x: 270, y: 252, k: 0.42, rot: 90 },
      { ware: 'napkin', x: 189, y: 625, k: 0.8, tag: [189, 420] },
      { ware: 'salad_fork', x: 183, y: 640, k: 0.85 },
      { ware: 'dinner_fork', x: 240, y: 640, k: 0.9 },
      { ware: 'dinner_plate', x: 532, y: 590, k: 0.9, tag: [532, 372] },
      { ware: 'salad_plate', x: 532, y: 590, k: 0.72, tag: [532, 425] },
      { ware: 'soup_bowl', x: 532, y: 592, k: 1.1 },
      { ware: 'dinner_knife', x: 835, y: 640 },
      { ware: 'soup_spoon', x: 915, y: 640 },
      { ware: 'water_glass', x: 725, y: 235, k: 0.6 },
      { ware: 'white_wine', x: 840, y: 290, k: 0.55 },
    ],
  },
  {
    key: 'formal',
    title: 'Formal',
    blurb: 'Every course has its own piece, set in the order it will be used. Follows the Formal Dinner chart.',
    rules: [
      'Use cutlery from the outside in, one piece for each course. On the left: the napkin on the far left, then the salad fork, the fish fork and the dinner fork.',
      'On the right, from the plate outward: the salad knife, the meat knife, the fish knife, the soup spoon, the tea spoon and the seafood fork. Knife blades face the plate.',
      'The forks, knives and spoons beside the plate line up at their bottom ends with the bottom of the plate.',
      'The teacup and saucer sit on the far right, beside the seafood fork.',
      'The plates are stacked in the centre: the service plate at the bottom, then the soup bowl, then the salad plate.',
      'The dessert fork and dessert spoon sit above the plates, the fork on top. Their handles point away from each other. The place card sits above them.',
      'The bread plate sits at the upper left with the butter knife across it.',
      'The salt and pepper sit to the right of the place card. They are passed together, even when only one is asked for.',
      'The glasses run in a line from the upper middle down to the right: water goblet, champagne flute, red wine, white wine and sherry.',
    ],
    // follows the "Formal Dinner" chart, plus the teacup and the salt and pepper
    items: [
      { ware: 'bread_plate', x: 150, y: 470, k: 0.6, tag: [150, 410] },
      { ware: 'butter_knife', x: 155, y: 475, k: 0.33, rot: 90 },
      { ware: 'napkin', x: 75, y: 707, k: 0.42 },
      { ware: 'salad_fork', x: 165, y: 679, k: 0.7 },
      { ware: 'fish_fork', x: 213, y: 679, k: 0.7 },
      { ware: 'dinner_fork', x: 261, y: 679, k: 0.7 },
      { ware: 'charger', x: 455, y: 665, k: 0.58, tag: [455, 800] },
      { ware: 'soup_bowl', x: 455, y: 665, k: 0.96, tag: [455, 563] },
      { ware: 'salad_plate', x: 455, y: 665, k: 0.31 },
      { ware: 'dessert_fork', x: 440, y: 445, k: 0.42, rot: 90 },
      { ware: 'dessert_spoon', x: 440, y: 490, k: 0.42, rot: -90 },
      { ware: 'place_card', x: 440, y: 395, k: 0.7 },
      { ware: 'salt_shaker', x: 545, y: 395, k: 0.7 },
      { ware: 'pepper_shaker', x: 600, y: 395, k: 0.7 },
      { ware: 'salad_knife', x: 635, y: 667, k: 0.62 },
      { ware: 'dinner_knife', x: 680, y: 667, k: 0.62 },
      { ware: 'fish_knife', x: 725, y: 667, k: 0.62 },
      { ware: 'soup_spoon', x: 773, y: 699, k: 0.62 },
      { ware: 'teaspoon', x: 815, y: 717, k: 0.52 },
      { ware: 'seafood_fork', x: 853, y: 708, k: 0.55 },
      { ware: 'teacup', x: 940, y: 700, k: 0.7 },
      { ware: 'water_glass', x: 700, y: 330, k: 0.55 },
      { ware: 'champagne_flute', x: 785, y: 345, k: 0.55 },
      { ware: 'red_wine', x: 860, y: 385, k: 0.5 },
      { ware: 'white_wine', x: 930, y: 440, k: 0.48 },
      { ware: 'sherry_glass', x: 970, y: 530, k: 0.35 },
    ],
  },
];

// ---------------------------------------------------------------- board
function Ring({ w, h }: { w: number; h: number }) {
  const beat = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (motionReduced()) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(beat, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(beat, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [beat]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute', left: -4, top: -4, width: w + 8, height: h + 8, borderRadius: 14,
        borderWidth: 3, borderColor: GOLD, backgroundColor: 'rgba(245,185,33,0.18)',
        opacity: beat.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }),
        transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }],
      }}
    />
  );
}

interface BoardProps {
  scene: Scene;
  bw: number;
  numbers: Record<string, number>;
  showNumbers: boolean;
  selected: string | null;
  onPick: (id: string) => void;
}

function Board({ scene, bw, numbers, showNumbers, selected, onPick }: BoardProps) {
  const s = bw / CANVAS_W;
  const bh = CANVAS_H * s;
  return (
    <View style={[styles.table, { width: bw, height: bh }]}>
      <Image
        source={IMG.mat}
        style={{ position: 'absolute', left: MAT.x * s, top: (MAT.y - CANVAS_Y0) * s, width: MAT.w * s, height: MAT.h * s }}
        resizeMode="stretch"
      />
      {scene.items.map((it, idx) => {
        const ware = WARE[it.ware];
        const nat = SIZE[ware.img];
        const k = it.k ?? 1;
        const iw = nat.w * s * k;
        const ih = nat.h * s * k;
        const swap = it.rot === 90 || it.rot === -90;
        const bw2 = swap ? ih : iw;
        const bh2 = swap ? iw : ih;
        const w = Math.max(bw2, 40);
        const h = Math.max(bh2, 40);
        const cx = it.x * s;
        const cy = (it.y - CANVAS_Y0) * s;
        const isSel = selected === it.ware;
        const dim = selected !== null && !isSel;
        return (
          <Pressable
            key={it.ware}
            onPress={() => onPick(it.ware)}
            accessibilityRole="button"
            accessibilityLabel={ware.name}
            style={{
              position: 'absolute', left: cx - w / 2, top: cy - h / 2, width: w, height: h,
              alignItems: 'center', justifyContent: 'center', zIndex: isSel ? 60 : idx + 1, opacity: dim ? 0.55 : 1,
            }}
          >
            {isSel && <Ring w={w} h={h} />}
            <Image
              source={IMG[ware.img]}
              style={{ width: iw, height: ih, transform: [{ rotate: `${it.rot ?? 0}deg` }] }}
              resizeMode="contain"
            />
          </Pressable>
        );
      })}

      {showNumbers &&
        scene.items.map((it) => {
          const tx = (it.tag ? it.tag[0] : it.x) * s;
          const ty = ((it.tag ? it.tag[1] : it.y) - CANVAS_Y0) * s;
          const isSel = selected === it.ware;
          return (
            <Pressable
              key={`tag-${it.ware}`}
              onPress={() => onPick(it.ware)}
              hitSlop={6}
              style={[styles.tag, { left: tx - 11, top: ty - 11, zIndex: 100 }, isSel && styles.tagSel]}
            >
              <Text style={[styles.tagText, isSel && { color: '#fff' }]}>{numbers[it.ware]}</Text>
            </Pressable>
          );
        })}
    </View>
  );
}

// ---------------------------------------------------------------- screen
export default function TableGuide() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: sw } = useWindowDimensions();

  const { muted, toggle: toggleSound } = useGameSound(false);
  const [tab, setTab] = useState<'settings' | 'glossary'>('settings');
  const [sceneIdx, setSceneIdx] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<{ on: boolean; target: string; asked: number; right: number; msg: string; ok: boolean }>({
    on: false, target: '', asked: 0, right: 0, msg: '', ok: true,
  });

  const scene = SCENES[sceneIdx];
  const bw = Math.round(Math.min(sw - 24, 560));

  // numbers run left to right, so they read like the labels in a diagram
  const ordered = useMemo(
    () => [...scene.items].sort((a, b) => a.x - b.x || a.y - b.y).map((i) => i.ware),
    [scene]
  );
  const numbers = useMemo(() => Object.fromEntries(ordered.map((id, i) => [id, i + 1])), [ordered]);

  function pickScene(i: number) {
    setSceneIdx(i);
    setSelected(null);
    setQuiz((q) => ({ ...q, on: false }));
  }

  function nextTarget(items: SceneItem[], not?: string) {
    const pool = items.map((i) => i.ware).filter((id) => id !== not);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function startQuiz() {
    setSelected(null);
    setQuiz({ on: true, target: nextTarget(scene.items), asked: 0, right: 0, msg: '', ok: true });
  }

  function handlePick(id: string) {
    if (!quiz.on) {
      playSfx('tap');
      setSelected((cur) => (cur === id ? null : id));
      return;
    }
    if (id === quiz.target) {
      playSfx('snap');
      setQuiz((q) => ({
        ...q, asked: q.asked + 1, right: q.right + 1, ok: true,
        msg: `Correct! That is the ${WARE[id].name.toLowerCase()}.`, target: nextTarget(scene.items, q.target),
      }));
    } else {
      playSfx('wrong');
      setQuiz((q) => ({ ...q, asked: q.asked + 1, ok: false, msg: `Not quite. That is the ${WARE[id].name.toLowerCase()}. Try again!` }));
    }
  }

  function step(dir: 1 | -1) {
    const i = selected ? ordered.indexOf(selected) : -1;
    const n = ordered.length;
    setSelected(ordered[(i + dir + n) % n]);
  }

  const sel = selected ? WARE[selected] : null;

  return (
    <View style={styles.screen}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
        <Defs>
          <LinearGradient id="tgdBg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={BG_GRADIENT[0]} />
            <Stop offset="0.5" stopColor={BG_GRADIENT[1]} />
            <Stop offset="1" stopColor={BG_GRADIENT[2]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#tgdBg)" />
      </Svg>

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={HEADER_TEXT} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>Table Setting Guide</Text>
          <Text style={styles.headerSub} numberOfLines={1}>Learn the names of wares, utensils and linens</Text>
        </View>
        <TouchableOpacity
          onPress={toggleSound}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Turn sound on' : 'Turn sound off'}
        >
          <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color={HEADER_TEXT} />
        </TouchableOpacity>
      </View>

      {/* tabs */}
      <View style={styles.tabs}>
        {(['settings', 'glossary'] as const).map((t) => (
          <TouchableOpacity key={t} style={[styles.tab, tab === t && styles.tabActive]} onPress={() => setTab(t)} accessibilityRole="button">
            <Ionicons name={t === 'settings' ? 'restaurant' : 'book'} size={15} color={tab === t ? '#3A2B1A' : BROWN} />
            <Text style={[styles.tabText, tab === t && { color: '#3A2B1A' }]}>{t === 'settings' ? 'Table settings' : 'Glossary'}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        {tab === 'settings' ? (
          <>
            <View style={styles.chips}>
              {SCENES.map((sc, i) => (
                <TouchableOpacity key={sc.key} style={[styles.chip, i === sceneIdx && styles.chipActive]} onPress={() => pickScene(i)} accessibilityRole="button">
                  <Text style={[styles.chipText, i === sceneIdx && { color: '#3A2B1A' }]}>{sc.title}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.blurb}>{scene.blurb}</Text>

            <Board
              key={scene.key}
              scene={scene}
              bw={bw}
              numbers={numbers}
              showNumbers={!quiz.on}
              selected={selected}
              onPick={handlePick}
            />

            {/* toolbar */}
            <View style={[styles.toolbar, { width: bw }]}>
              {quiz.on ? (
                <TouchableOpacity style={[styles.toolBtn, { backgroundColor: BROWN }]} onPress={() => setQuiz((q) => ({ ...q, on: false }))}>
                  <Ionicons name="close" size={15} color="#fff" />
                  <Text style={[styles.toolText, { color: '#fff' }]}>End quiz</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={[styles.toolBtn, { backgroundColor: GOLD }]} onPress={startQuiz}>
                  <Ionicons name="help-circle" size={16} color="#3A2B1A" />
                  <Text style={styles.toolText}>Quiz me</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.toolBtn, { backgroundColor: '#fff' }]} onPress={() => router.push('/(student)/table-game' as any)}>
                <Ionicons name="game-controller" size={15} color={BROWN} />
                <Text style={[styles.toolText, { color: BROWN }]}>Practice in the game</Text>
              </TouchableOpacity>
            </View>

            {/* quiz card, info card, or prompt */}
            <View style={{ width: bw }}>
              {quiz.on ? (
                <FadeIn style={styles.card}>
                  <Text style={styles.cardKicker}>QUIZ · {quiz.right} / {quiz.asked} correct</Text>
                  <Text style={styles.quizPrompt}>Tap the {WARE[quiz.target].name.toLowerCase()}</Text>
                  {quiz.msg ? (
                    <View style={styles.quizMsgRow}>
                      <Ionicons name={quiz.ok ? 'checkmark-circle' : 'close-circle'} size={16} color={quiz.ok ? GREEN : RED} />
                      <Text style={[styles.quizMsg, { color: quiz.ok ? GREEN : RED }]}>{quiz.msg}</Text>
                    </View>
                  ) : null}
                </FadeIn>
              ) : sel ? (
                <FadeIn key={sel.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.numBadge}>
                      <Text style={styles.numBadgeText}>{numbers[sel.id]}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.cardTitle} numberOfLines={2}>{sel.name}</Text>
                      <Text style={styles.cardKickerLight}>{sel.group}</Text>
                    </View>
                    <TouchableOpacity onPress={() => step(-1)} style={styles.stepBtn} accessibilityLabel="Previous item">
                      <Ionicons name="chevron-back" size={18} color={BROWN} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => step(1)} style={styles.stepBtn} accessibilityLabel="Next item">
                      <Ionicons name="chevron-forward" size={18} color={BROWN} />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.cardBody}>{sel.about}</Text>
                  <View style={styles.placeRow}>
                    <Ionicons name="location" size={15} color={ORANGE} />
                    <Text style={styles.placeText}>{sel.place}</Text>
                  </View>
                </FadeIn>
              ) : (
                <View style={styles.card}>
                  <View style={styles.cardTop}>
                    <Ionicons name="hand-left" size={20} color={ORANGE} />
                    <Text style={[styles.cardBody, { flex: 1, marginTop: 0 }]}>Tap any item on the table, or a name below, to learn what it is and where it goes.</Text>
                  </View>
                </View>
              )}
            </View>

            {/* names */}
            {!quiz.on && (
              <View style={[styles.card, { width: bw }]}>
                <Text style={styles.cardKicker}>NAMES ON THIS TABLE</Text>
                <View style={styles.legend}>
                  {ordered.map((id) => (
                    <TouchableOpacity
                      key={id}
                      style={[styles.legendRow, selected === id && styles.legendRowSel]}
                      onPress={() => setSelected((cur) => (cur === id ? null : id))}
                      accessibilityRole="button"
                    >
                      <View style={[styles.legendNum, selected === id && { backgroundColor: ORANGE }]}>
                        <Text style={[styles.legendNumText, selected === id && { color: '#fff' }]}>{numbers[id]}</Text>
                      </View>
                      <Text style={styles.legendName} numberOfLines={1}>{WARE[id].name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <View style={[styles.card, { width: bw }]}>
              <Text style={styles.cardKicker}>PLACEMENT RULES</Text>
              {scene.rules.map((r) => (
                <View key={r} style={styles.ruleRow}>
                  <Ionicons name="checkmark-circle" size={16} color={GREEN} />
                  <Text style={styles.ruleText}>{r}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <>
            <Text style={styles.blurb}>Every piece you may see on a table, and where it goes.</Text>
            {(['Dishes', 'Cutlery', 'Glassware', 'Linen & extras'] as Group[]).map((g) => (
              <View key={g} style={{ width: bw }}>
                <Text style={styles.groupHeader}>{g.toUpperCase()}</Text>
                {WARES.filter((w) => w.group === g).map((w) => {
                  const nat = SIZE[w.img] ?? { w: MAT.w, h: MAT.h };
                  const f = Math.min(52 / nat.w, 60 / nat.h);
                  return (
                    <View key={w.id} style={styles.wareCard}>
                      <View style={[styles.wareThumb, w.img === 'mat' || w.img === 'placecard' ? { backgroundColor: TABLE_COLOR } : null]}>
                        <Image source={IMG[w.img]} style={{ width: nat.w * f, height: nat.h * f }} resizeMode="contain" />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.wareName}>{w.name}</Text>
                        <Text style={styles.wareAbout}>{w.about}</Text>
                        <View style={styles.placeRow}>
                          <Ionicons name="location" size={14} color={ORANGE} />
                          <Text style={styles.placeText}>{w.place}</Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG_GRADIENT[1] },
  header: {
    backgroundColor: HEADER_BG, paddingBottom: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderBottomLeftRadius: 22, borderBottomRightRadius: 22,
  },
  backBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.28)' },
  headerTitle: { fontSize: 17, fontWeight: '900', color: HEADER_TEXT },
  headerSub: { fontSize: 12, fontWeight: '700', color: HEADER_TEXT, opacity: 0.85, marginTop: 1 },

  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12, width: '100%', maxWidth: 600, alignSelf: 'center' },
  tab: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: 999,
    backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(92, 44, 22, 0.12)',
  },
  tabActive: { backgroundColor: GOLD, borderColor: GOLD },
  tabText: { fontSize: 13, fontWeight: '800', color: BROWN },

  content: { alignItems: 'center', paddingTop: 14, gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', paddingHorizontal: 16 },
  chip: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(92, 44, 22, 0.12)' },
  chipActive: { backgroundColor: GOLD, borderColor: GOLD },
  chipText: { fontSize: 13, fontWeight: '800', color: BROWN },
  blurb: { fontSize: 13, color: MUTED, fontWeight: '600', textAlign: 'center', paddingHorizontal: 24 },

  table: {
    backgroundColor: TABLE_COLOR, borderRadius: 18, overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.2, shadowRadius: 9, elevation: 5,
  },
  tag: {
    position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: GOLD,
  },
  tagSel: { backgroundColor: ORANGE, borderColor: '#fff' },
  tagText: { fontSize: 11, fontWeight: '900', color: '#3A2B1A' },

  toolbar: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  toolBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9,
    borderWidth: 1, borderColor: 'rgba(92, 44, 22, 0.12)',
  },
  toolText: { fontSize: 13, fontWeight: '800', color: '#3A2B1A' },

  card: {
    backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: 'rgba(92, 44, 22, 0.08)',
    borderBottomWidth: 3, borderBottomColor: 'rgba(92, 44, 22, 0.14)',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 7, elevation: 4,
  },
  cardKicker: { fontSize: 11, fontWeight: '900', color: ORANGE, letterSpacing: 1 },
  cardKickerLight: { fontSize: 11, fontWeight: '800', color: MUTED, marginTop: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 17, fontWeight: '900', color: BROWN },
  cardBody: { fontSize: 13, color: BROWN, lineHeight: 19, marginTop: 8 },
  numBadge: { width: 30, height: 30, borderRadius: 15, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
  numBadgeText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  stepBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#F6EFE0', alignItems: 'center', justifyContent: 'center' },
  placeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 8 },
  placeText: { flex: 1, fontSize: 12, color: MUTED, fontWeight: '700', lineHeight: 17 },

  quizPrompt: { fontSize: 20, fontWeight: '900', color: BROWN, marginTop: 4 },
  quizMsgRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  quizMsg: { flex: 1, fontSize: 13, fontWeight: '800' },

  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  legendRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingLeft: 5, paddingRight: 12, borderRadius: 999,
    backgroundColor: '#FAF6EE', maxWidth: '100%',
  },
  legendRowSel: { backgroundColor: '#FEF6DF', borderWidth: 1, borderColor: GOLD },
  legendNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center' },
  legendNumText: { fontSize: 11, fontWeight: '900', color: '#3A2B1A' },
  legendName: { fontSize: 12, fontWeight: '800', color: BROWN, flexShrink: 1 },

  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 8 },
  ruleText: { flex: 1, fontSize: 13, color: BROWN, lineHeight: 18, fontWeight: '600' },

  groupHeader: { fontSize: 12, fontWeight: '900', color: BROWN, letterSpacing: 0.8, marginTop: 6, marginBottom: 8 },
  wareCard: {
    flexDirection: 'row', gap: 12, backgroundColor: '#fff', borderRadius: 18, padding: 12, marginBottom: 10,
    borderWidth: 1, borderColor: 'rgba(92, 44, 22, 0.08)', borderBottomWidth: 3, borderBottomColor: 'rgba(92, 44, 22, 0.14)',
  },
  wareThumb: { width: 64, height: 72, borderRadius: 14, backgroundColor: '#FAF6EE', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  wareName: { fontSize: 15, fontWeight: '900', color: BROWN },
  wareAbout: { fontSize: 12, color: BROWN, lineHeight: 17, marginTop: 3 },
});