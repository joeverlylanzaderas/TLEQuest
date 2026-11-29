// mobile/app/(student)/table-game.tsx
// Table Setting Game: drag the plates, napkin, cutlery and glasses to the right place on the placemat.
// Levels 1–6 follow the sample table settings used for quest references; 7–9 are the Basic, Casual and
// Formal settings of the Table Setting Guide.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Animated,
  PanResponder,
  Image,
  Platform,
  Vibration,
  BackHandler,
  useWindowDimensions,
} from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useNavigation } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { T, HEADER_BG, HEADER_TEXT, activeTheme } from '../../src/theme/theme';
import { Confetti, FadeIn, PressableScale } from '../../src/components/Motion';
import { useAuth } from '../../src/context/AuthContext';
import { playSfx, useGameSound } from '../../src/utils/gameSound';
import { IMG, SIZE, CANVAS_W, CANVAS_Y0, CANVAS_H, MAT } from '../../src/constants/tableAssets';

const GOLD = T('#F5B921');
const BROWN = T('#5C2C16');
const ORANGE = T('#EA580C');
const MUTED = T('#8A6A2A');
const GREEN = '#22C55E';
const DARK_GREEN = '#15803D';

const BG_GRADIENT: [string, string, string] =
  activeTheme === 'school' ? ['#F3F8FF', '#D9E7F8', '#FBF3D6'] : ['#FFF7E0', '#FFE9B5', '#FFD08A'];
const TABLE_COLOR = activeTheme === 'school' ? '#6D8198' : '#7E4E2D';
const TABLE_RIM = activeTheme === 'school' ? '#4E627A' : '#58331A';

// ---------------------------------------------------------------- the pieces (pictures in assets/images/table-game)
type Kind =
  | 'charger' | 'plate' | 'salad' | 'bowl' | 'bread' | 'napkin'
  | 'fork' | 'knife' | 'spoon' | 'dfork' | 'dspoon' | 'bknife'
  | 'card' | 'water' | 'redwine' | 'whitewine' | 'flute' | 'sherry' | 'cup' | 'salt' | 'pepper';

// img = key in IMG / SIZE, z = what sits on top of what
const KIND: Record<Kind, { img: string; label: string; z: number }> = {
  charger: { img: 'charger', label: 'Service plate', z: 1 },
  plate: { img: 'plate', label: 'Plate', z: 2 },
  salad: { img: 'plate', label: 'Salad plate', z: 3 },
  bowl: { img: 'bowl', label: 'Bowl', z: 4 },
  bread: { img: 'bread', label: 'Bread plate', z: 2 },
  napkin: { img: 'napkin', label: 'Napkin', z: 5 },
  fork: { img: 'fork', label: 'Fork', z: 6 },
  knife: { img: 'knife', label: 'Knife', z: 6 },
  spoon: { img: 'spoon', label: 'Spoon', z: 6 },
  dfork: { img: 'fork_h', label: 'Dessert fork', z: 6 },
  dspoon: { img: 'spoon_h', label: 'Dessert spoon', z: 6 },
  bknife: { img: 'knife_h', label: 'Butter knife', z: 7 },
  card: { img: 'placecard', label: 'Place card', z: 6 },
  water: { img: 'water_glass', label: 'Glass', z: 6 },
  redwine: { img: 'glass_red', label: 'Red wine', z: 6 },
  whitewine: { img: 'glass_white', label: 'White wine', z: 6 },
  flute: { img: 'champagne_flute', label: 'Champagne flute', z: 6 },
  sherry: { img: 'glass_white', label: 'Sherry glass', z: 6 }, // the white wine glass drawn smaller
  cup: { img: 'teacup', label: 'Teacup', z: 6 },
  salt: { img: 'salt', label: 'Salt', z: 6 },
  pepper: { img: 'pepper', label: 'Pepper', z: 6 },
};
const SKEY = (k: Kind): string => KIND[k].img;
const LABEL = (k: Kind): string => KIND[k].label;
const Z = (k: Kind): number => KIND[k].z;

// ---------------------------------------------------------------- levels
// 1–6: the accepted formations of the sample table settings used for quest references.
// 7–9: the Basic, Casual and Formal settings of the Table Setting Guide.
interface Slot {
  id: string;
  kinds: Kind[];
  x: number; // centre in illustration coordinates
  y: number;
  k?: number; // size when placed (1 = natural)
  label?: string; // name shown on the outline (e.g. "Salad fork")
  optional?: boolean;
  z?: number; // layer when placed, if it differs from the piece's usual one
  after?: string; // id of the slot this one sits on; it opens once that piece is placed
}
interface Level {
  key: string;
  title: string;
  blurb: string;
  items: Kind[];
  slots: Slot[];
}

const GLASS: Slot = { id: 'glass', kinds: ['water'], x: 850, y: 240, k: 0.62 };
const PLATE: Slot = { id: 'plate', kinds: ['plate'], x: 532, y: 585, k: 0.88 };
const BOWL: Slot = { id: 'bowl', kinds: ['bowl'], x: 199, y: 215, optional: true };

const LEVELS: Level[] = [
  {
    key: 'napkin_left',
    title: 'Napkin beside the fork',
    blurb: 'Napkin on the far left, then the fork, the plate, and the knife and spoon on the right.',
    items: ['napkin', 'fork', 'plate', 'knife', 'spoon', 'water'],
    slots: [
      { id: 'napkin', kinds: ['napkin'], x: 100, y: 625, k: 0.8 },
      { id: 'fork', kinds: ['fork'], x: 238, y: 640 },
      PLATE,
      { id: 'knife', kinds: ['knife'], x: 830, y: 640 },
      { id: 'spoon', kinds: ['spoon'], x: 932, y: 640 },
      GLASS,
    ],
  },
  {
    key: 'napkin_on_plate',
    title: 'Napkin on the plate',
    blurb: 'Napkin folded on the plate. Fork on the left, knife and spoon on the right.',
    items: ['plate', 'napkin', 'fork', 'knife', 'spoon', 'water'],
    slots: [
      PLATE,
      { id: 'napkin', kinds: ['napkin'], x: 532, y: 585, k: 0.55, after: 'plate' },
      { id: 'fork', kinds: ['fork'], x: 238, y: 640 },
      { id: 'knife', kinds: ['knife'], x: 830, y: 640 },
      { id: 'spoon', kinds: ['spoon'], x: 932, y: 640 },
      GLASS,
    ],
  },
  {
    key: 'cutlery_right',
    title: 'Fork, knife and spoon on the right',
    blurb: 'Napkin on the left of the plate. Fork, knife and spoon together on the right, in any order.',
    items: ['napkin', 'plate', 'fork', 'knife', 'spoon', 'water'],
    slots: [
      { id: 'napkin', kinds: ['napkin'], x: 150, y: 625 },
      PLATE,
      { id: 'c1', kinds: ['fork', 'knife', 'spoon'], x: 808, y: 640 },
      { id: 'c2', kinds: ['fork', 'knife', 'spoon'], x: 878, y: 640 },
      { id: 'c3', kinds: ['fork', 'knife', 'spoon'], x: 952, y: 640 },
      GLASS,
    ],
  },
  {
    key: 'fork_spoon_right',
    title: 'Fork and spoon on the right',
    blurb: 'Napkin on the left of the plate. Fork and spoon together on the right. No knife.',
    items: ['napkin', 'plate', 'fork', 'spoon', 'water'],
    slots: [
      { id: 'napkin', kinds: ['napkin'], x: 150, y: 625 },
      PLATE,
      { id: 'c1', kinds: ['fork', 'spoon'], x: 830, y: 640 },
      { id: 'c2', kinds: ['fork', 'spoon'], x: 925, y: 640 },
      GLASS,
    ],
  },
  {
    key: 'napkin_tucked',
    title: 'Cutlery in the napkin (on the plate)',
    blurb: 'Fork and spoon tucked in the folded napkin on the plate. The bowl at the upper left is a bonus.',
    items: ['plate', 'napkin', 'fork', 'spoon', 'water', 'bowl'],
    slots: [
      PLATE,
      { id: 'napkin', kinds: ['napkin'], x: 532, y: 585, k: 0.62, after: 'plate' },
      { id: 't1', kinds: ['fork', 'spoon'], x: 508, y: 595, k: 0.5, after: 'napkin' },
      { id: 't2', kinds: ['fork', 'spoon'], x: 562, y: 595, k: 0.5, after: 'napkin' },
      GLASS,
      BOWL,
    ],
  },
  {
    key: 'tucked_beside_plate',
    title: 'Cutlery in the napkin (beside the plate)',
    blurb: 'Fork and spoon tucked in the napkin, placed beside the plate. The bowl is a bonus.',
    items: ['napkin', 'plate', 'fork', 'spoon', 'water', 'bowl'],
    slots: [
      { id: 'napkin', kinds: ['napkin'], x: 150, y: 625 },
      { id: 't1', kinds: ['fork', 'spoon'], x: 122, y: 650, k: 0.8, after: 'napkin' },
      { id: 't2', kinds: ['fork', 'spoon'], x: 184, y: 650, k: 0.8, after: 'napkin' },
      PLATE,
      GLASS,
      BOWL,
    ],
  },
  {
    key: 'basic',
    title: 'Basic setting',
    blurb: 'The fork rests on the napkin at the left. The plate is in the middle, the knife and spoon are on the right, and the water glass is above the knife.',
    items: ['napkin', 'fork', 'plate', 'knife', 'spoon', 'water'],
    slots: [
      { id: 'napkin', kinds: ['napkin'], x: 172, y: 610, k: 0.72 },
      { id: 'fork', kinds: ['fork'], x: 182, y: 615, k: 0.9, label: 'Dinner fork', after: 'napkin' },
      { id: 'plate', kinds: ['plate'], x: 532, y: 585, k: 0.88, label: 'Dinner plate' },
      { id: 'knife', kinds: ['knife'], x: 850, y: 640, label: 'Dinner knife' },
      { id: 'spoon', kinds: ['spoon'], x: 935, y: 640 },
      { id: 'water', kinds: ['water'], x: 789, y: 262, k: 0.62, label: 'Water glass' },
    ],
  },
  {
    key: 'casual',
    title: 'Casual setting',
    blurb: 'Salad fork and dinner fork on the napkin at the left. Dinner plate, salad plate and soup bowl stacked in the middle. Knife and spoon on the right. The bread plate with its butter knife is at the upper left, and the water and wine glasses are at the upper right.',
    items: ['napkin', 'fork', 'fork', 'plate', 'salad', 'bowl', 'knife', 'spoon', 'bread', 'bknife', 'water', 'whitewine'],
    slots: [
      { id: 'napkin', kinds: ['napkin'], x: 189, y: 625, k: 0.8 },
      { id: 'sf', kinds: ['fork'], x: 183, y: 640, k: 0.85, label: 'Salad fork', after: 'napkin' },
      { id: 'df', kinds: ['fork'], x: 240, y: 640, k: 0.9, label: 'Dinner fork', after: 'napkin' },
      { id: 'plate', kinds: ['plate'], x: 532, y: 590, k: 0.9, label: 'Dinner plate' },
      { id: 'salad', kinds: ['salad'], x: 532, y: 590, k: 0.72, after: 'plate' },
      { id: 'bowl', kinds: ['bowl'], x: 532, y: 592, k: 1.1, label: 'Soup bowl', after: 'salad' },
      { id: 'knife', kinds: ['knife'], x: 835, y: 640, label: 'Dinner knife' },
      { id: 'spoon', kinds: ['spoon'], x: 915, y: 640, label: 'Soup spoon' },
      { id: 'bread', kinds: ['bread'], x: 268, y: 245, k: 0.8 },
      { id: 'bknife', kinds: ['bknife'], x: 270, y: 252, k: 0.42, after: 'bread' },
      { id: 'water', kinds: ['water'], x: 725, y: 235, k: 0.6, label: 'Water glass' },
      { id: 'wine', kinds: ['whitewine'], x: 840, y: 290, k: 0.55, label: 'Wine glass' },
    ],
  },
  {
    key: 'formal',
    title: 'Formal setting',
    blurb: 'Every course has its own piece, used from the outside in. The napkin is on the far left, the service plate holds the soup bowl and salad plate, the place card sits above the dessert fork and spoon with the salt and pepper beside it, the glasses run in a line at the upper right, and the teacup sits beside the seafood fork.',
    items: [
      'charger', 'bowl', 'salad', 'napkin', 'fork', 'fork', 'fork', 'knife', 'knife', 'knife', 'spoon', 'spoon', 'fork',
      'bread', 'bknife', 'card', 'salt', 'pepper', 'dfork', 'dspoon', 'cup', 'water', 'flute', 'redwine', 'whitewine', 'sherry',
    ],
    // follows the "Formal Dinner" chart, numbered 1 to 23, plus the teacup and the salt and pepper
    slots: [
      { id: 'f1', kinds: ['fork'], x: 165, y: 679, k: 0.7, label: 'Salad fork' }, // 1
      { id: 'f2', kinds: ['fork'], x: 213, y: 679, k: 0.7, label: 'Fish fork' }, // 2
      { id: 'f3', kinds: ['fork'], x: 261, y: 679, k: 0.7, label: 'Dinner fork' }, // 3
      { id: 'napkin', kinds: ['napkin'], x: 75, y: 707, k: 0.42 }, // 4
      { id: 'bknife', kinds: ['bknife'], x: 155, y: 475, k: 0.33, after: 'bread' }, // 5
      { id: 'bread', kinds: ['bread'], x: 150, y: 470, k: 0.6 }, // 6
      { id: 'dspoon', kinds: ['dspoon'], x: 440, y: 490, k: 0.42 }, // 7
      { id: 'dfork', kinds: ['dfork'], x: 440, y: 445, k: 0.42 }, // 8
      { id: 'card', kinds: ['card'], x: 440, y: 395, k: 0.7 }, // 9
      { id: 'salt', kinds: ['salt'], x: 545, y: 395, k: 0.7 }, // beside the place card
      { id: 'pepper', kinds: ['pepper'], x: 600, y: 395, k: 0.7 },
      { id: 'salad', kinds: ['salad'], x: 455, y: 665, k: 0.31, z: 5, after: 'bowl' }, // 10, sits in the soup bowl
      { id: 'bowl', kinds: ['bowl'], x: 455, y: 665, k: 0.96, label: 'Soup bowl', after: 'charger' }, // 11
      { id: 'charger', kinds: ['charger'], x: 455, y: 665, k: 0.58, label: 'Service plate' }, // 12
      { id: 'k1', kinds: ['knife'], x: 635, y: 667, k: 0.62, label: 'Salad knife' }, // 13
      { id: 'k2', kinds: ['knife'], x: 680, y: 667, k: 0.62, label: 'Meat knife' }, // 14
      { id: 'k3', kinds: ['knife'], x: 725, y: 667, k: 0.62, label: 'Fish knife' }, // 15
      { id: 's1', kinds: ['spoon'], x: 773, y: 699, k: 0.62, label: 'Soup spoon' }, // 16
      { id: 's2', kinds: ['spoon'], x: 815, y: 717, k: 0.52, label: 'Tea spoon' }, // 17
      { id: 'f4', kinds: ['fork'], x: 853, y: 708, k: 0.55, label: 'Seafood fork' }, // 18
      { id: 'cup', kinds: ['cup'], x: 940, y: 700, k: 0.7 }, // beside the seafood fork
      { id: 'water', kinds: ['water'], x: 700, y: 330, k: 0.55, label: 'Water goblet' }, // 19
      { id: 'flute', kinds: ['flute'], x: 785, y: 345, k: 0.55 }, // 20
      { id: 'red', kinds: ['redwine'], x: 860, y: 385, k: 0.5 }, // 21
      { id: 'white', kinds: ['whitewine'], x: 930, y: 440, k: 0.48 }, // 22
      { id: 'sherry', kinds: ['sherry'], x: 970, y: 530, k: 0.35 }, // 23
    ],
  },
];

type Mode = 'guided' | 'challenge';

function starsFor(mode: Mode, mistakes: number, hints: number): number {
  const score = mistakes + hints * 2;
  const s = score === 0 ? 3 : score <= 2 ? 2 : 1;
  return mode === 'guided' ? Math.min(s, 2) : s;
}

function fmtTime(t: number): string {
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- draggable piece
interface PieceProps {
  id: string;
  kind: Kind;
  s: number; // board scale (px per illustration px)
  home: { x: number; y: number }; // tray top-left
  trayScale: number;
  size: { w: number; h: number }; // wrapper size in px
  snapped: boolean;
  onPickup: (id: string) => void;
  onDrop: (id: string, cx: number, cy: number) => { x: number; y: number; k: number; z?: number } | null;
}

function Piece(props: PieceProps) {
  const p = useRef(props);
  p.current = props;
  const pos = useRef(new Animated.ValueXY({ x: props.home.x, y: props.home.y })).current;
  const sc = useRef(new Animated.Value(props.trayScale)).current;
  const start = useRef({ x: props.home.x, y: props.home.y });
  const last = useRef({ x: props.home.x, y: props.home.y });
  const [dragging, setDragging] = useState(false);
  const [slotZ, setSlotZ] = useState<number | undefined>(undefined);

  const settle = (x: number, y: number, k: number) => {
    last.current = { x, y };
    Animated.parallel([
      Animated.spring(pos, { toValue: { x, y }, useNativeDriver: false, friction: 7, tension: 95 }),
      Animated.spring(sc, { toValue: k, useNativeDriver: false, friction: 7, tension: 115 }),
    ]).start();
  };

  const finish = () => {
    setDragging(false);
    const { w, h } = p.current.size;
    const res = p.current.onDrop(p.current.id, last.current.x + w / 2, last.current.y + h / 2);
    if (res) {
      setSlotZ(res.z);
      settle(res.x, res.y, res.k);
    } else {
      setSlotZ(undefined);
      settle(p.current.home.x, p.current.home.y, p.current.trayScale);
    }
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        pos.stopAnimation((v) => {
          start.current = { x: v.x, y: v.y };
          last.current = { x: v.x, y: v.y };
        });
        sc.stopAnimation();
        p.current.onPickup(p.current.id);
        setDragging(true);
        Animated.spring(sc, { toValue: 1, useNativeDriver: false, friction: 7, tension: 125 }).start();
      },
      onPanResponderMove: (_, g) => {
        const x = start.current.x + g.dx;
        const y = start.current.y + g.dy - 18;
        last.current = { x, y };
        pos.setValue({ x, y });
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    })
  ).current;

  const { s, kind, size, snapped } = props;
  const dim = SIZE[SKEY(kind)];

  return (
    <Animated.View
      {...pan.panHandlers}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      style={[
        styles.piece,
        {
          width: size.w,
          height: size.h,
          zIndex: dragging ? 100 : (slotZ ?? Z(kind)) + 2,
          transform: [{ translateX: pos.x }, { translateY: pos.y }, { scale: sc }],
        },
        snapped && !dragging && styles.pieceSnapped,
        dragging && styles.pieceDragging,
      ]}
    >
      <Image source={IMG[SKEY(kind)]} style={{ width: dim.w * s, height: dim.h * s }} resizeMode="contain" />
    </Animated.View>
  );
}

// ---------------------------------------------------------------- the board + tray
interface ArenaProps {
  level: Level;
  mode: Mode;
  bw: number;
  cols: number;
  peek: boolean;
  onMistake: () => void;
  onComplete: () => void;
  onProgress: (placed: number, total: number) => void;
}

function Arena({ level, mode, bw, cols, peek, onMistake, onComplete, onProgress }: ArenaProps) {
  const s = bw / CANVAS_W;
  const bh = CANVAS_H * s;
  const cell = bw / cols;
  const rows = Math.ceil(level.items.length / cols);
  const trayHeaderH = 24;
  const trayTop = bh + 12;
  const arenaH = trayTop + trayHeaderH + rows * cell + 8;
  const threshold = Math.max(34, bw * 0.15);

  const [placed, setPlaced] = useState<Record<string, string>>({});
  const placedRef = useRef<Record<string, string>>({});
  const doneRef = useRef(false);
  const [dragKind, setDragKind] = useState<Kind | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (hintTimer.current) clearTimeout(hintTimer.current); }, []);

  const items = useMemo(() => level.items.map((kind, i) => ({ id: `${kind}-${i}`, kind })), [level]);
  const required = useMemo(
    () =>
      items.filter((it) => {
        const ok = level.slots.filter((sl) => sl.kinds.includes(it.kind));
        return !ok.every((sl) => sl.optional);
      }),
    [items, level.slots]
  );
  const slotById = useMemo(() => Object.fromEntries(level.slots.map((sl) => [sl.id, sl])), [level.slots]);
  const slotName = (sl: Slot) => sl.label ?? (sl.kinds.length === 1 ? LABEL(sl.kinds[0]) : 'Cutlery');
  // a slot that sits on another piece opens once that piece is down
  const isLocked = (sl: Slot, taken: Set<string>) => Boolean(sl.after && !taken.has(sl.after));

  const showHint = (msg: string) => {
    setHint(msg);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(null), 2200);
  };

  const commit = (next: Record<string, string>) => {
    placedRef.current = next;
    setPlaced(next);
    const done = required.filter((it) => next[it.id]).length;
    onProgress(done, required.length);
    if (done === required.length && !doneRef.current) {
      doneRef.current = true;
      setTimeout(onComplete, 450);
    }
  };

  const slotCenter = (sl: Slot) => ({ x: sl.x * s, y: (sl.y - CANVAS_Y0) * s });

  const handlePickup = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (item) setDragKind(item.kind);
    if (!placedRef.current[id]) return;
    const next = { ...placedRef.current };
    delete next[id];
    doneRef.current = false;
    commit(next);
    playSfx('pick');
  };

  const handleDrop = (id: string, cx: number, cy: number) => {
    setDragKind(null);
    const item = items.find((i) => i.id === id)!;
    const taken = new Set(Object.values(placedRef.current));
    let best: { slot: Slot; d: number } | null = null;
    let blocked: { slot: Slot; d: number } | null = null;
    for (const sl of level.slots) {
      if (!sl.kinds.includes(item.kind) || taken.has(sl.id)) continue;
      const c = slotCenter(sl);
      const d = Math.hypot(cx - c.x, cy - c.y);
      if (d >= threshold) continue;
      if (isLocked(sl, taken)) {
        if (!blocked || d < blocked.d) blocked = { slot: sl, d };
      } else if (!best || d < best.d) {
        best = { slot: sl, d };
      }
    }
    if (best) {
      commit({ ...placedRef.current, [id]: best.slot.id });
      playSfx('snap');
      Vibration.vibrate(12);
      const c = slotCenter(best.slot);
      const w = Math.max(SIZE[SKEY(item.kind)].w * s, 56);
      const h = Math.max(SIZE[SKEY(item.kind)].h * s, 56);
      return { x: c.x - w / 2, y: c.y - h / 2, k: best.slot.k ?? 1, z: best.slot.z };
    }
    if (blocked) {
      // right place, wrong order: not a mistake, just say what goes first
      const under = slotById[blocked.slot.after!];
      showHint(`Right spot! Put the ${slotName(under).toLowerCase()} down first.`);
      playSfx('tap');
      return null;
    }
    if (cy < trayTop - 8) {
      onMistake();
      playSfx('wrong');
      Vibration.vibrate(40);
    }
    return null;
  };

  const ghostsOn = mode === 'guided' || peek;
  const takenSlots = new Set(Object.values(placed));
  const trayBodyTop = trayTop + trayHeaderH;

  // outlines that are open now; while a piece is held, the ones it fits are lit and named
  const open = level.slots.filter((sl) => !takenSlots.has(sl.id) && !isLocked(sl, takenSlots));
  const boxOf = (sl: Slot) => {
    const c = slotCenter(sl);
    const w = Math.max(...sl.kinds.map((kd) => SIZE[SKEY(kd)].w)) * s * (sl.k ?? 1);
    const h = Math.max(...sl.kinds.map((kd) => SIZE[SKEY(kd)].h)) * s * (sl.k ?? 1);
    return { left: c.x - w / 2, top: c.y - h / 2, w, h, cx: c.x };
  };
  const lit = dragKind ? open.filter((sl) => sl.kinds.includes(dragKind)) : [];
  const tags: { id: string; text: string; left: number; top: number; w: number; below: boolean }[] = [];
  [...lit]
    .sort((a, b) => a.x - b.x)
    .forEach((sl) => {
      const bx = boxOf(sl);
      const text = slotName(sl) + (sl.optional ? ' · Bonus' : '');
      const tw = text.length * 6.4 + 18;
      const left = Math.min(Math.max(2, bx.cx - tw / 2), bw - tw - 2);
      // a name sits above its outline; if it would run into the name before it, it goes below instead
      const prev = tags[tags.length - 1];
      const below = Boolean(prev && !prev.below && left < prev.left + prev.w + 4);
      const top = below ? bx.top + bx.h + 4 : bx.top - 24;
      tags.push({ id: sl.id, text, left, top: Math.max(2, Math.min(top, bh - 24)), w: tw, below });
    });

  return (
    <View style={{ width: bw, height: arenaH }}>
      {/* table + placemat */}
      <View style={[styles.table, { width: bw, height: bh }]}>
        <View style={styles.tableInnerHighlight} pointerEvents="none" />
        <Image
          source={IMG.mat}
          style={{ position: 'absolute', left: MAT.x * s, top: (MAT.y - CANVAS_Y0) * s, width: MAT.w * s, height: MAT.h * s }}
          resizeMode="stretch"
        />
      </View>

      {/* where things go */}
      {ghostsOn &&
        open.map((sl) => {
          const bx = boxOf(sl);
          const isLit = lit.includes(sl);
          return (
            <View
              key={sl.id}
              pointerEvents="none"
              style={[
                styles.ghost,
                sl.optional && styles.ghostOptional,
                dragKind && !isLit && styles.ghostDim,
                isLit && styles.ghostLit,
                { left: bx.left, top: bx.top, width: bx.w, height: bx.h, borderRadius: Math.min(16, bx.w / 2) },
              ]}
            />
          );
        })}
      {ghostsOn &&
        tags.map((t) => (
          <View key={`tag-${t.id}`} pointerEvents="none" style={[styles.slotTag, { left: t.left, top: t.top }]}>
            <Text style={styles.slotTagText}>{t.text}</Text>
          </View>
        ))}

      {hint ? (
        <View pointerEvents="none" style={[styles.hintToast, { width: bw - 24 }]}>
          <Ionicons name="information-circle" size={16} color="#3A2B1A" />
          <Text style={styles.hintText}>{hint}</Text>
        </View>
      ) : null}

      {/* tray dock */}
      <View style={[styles.tray, { top: trayTop, width: bw, height: trayHeaderH + rows * cell + 6 }]}>
        <View style={styles.trayHeader}>
          <Ionicons name="albums-outline" size={12} color={BROWN} />
          <Text style={styles.trayHeaderText}>
            ITEM TRAY{ghostsOn ? ' · PICK ONE UP TO SEE WHERE IT GOES' : ''}
          </Text>
        </View>
      </View>

      {/* the name of each piece, under its place in the tray */}
      {items.map((it, i) =>
        placed[it.id] ? null : (
          <Text
            key={`name-${it.id}`}
            pointerEvents="none"
            numberOfLines={2}
            style={[styles.trayName, { left: (i % cols) * cell, top: trayBodyTop + Math.floor(i / cols) * cell + cell - 24, width: cell }]}
          >
            {LABEL(it.kind)}
          </Text>
        )
      )}

      {items.map((it, i) => {
        const dim = SIZE[SKEY(it.kind)];
        const w = Math.max(dim.w * s, 56);
        const h = Math.max(dim.h * s, 56);
        const col = i % cols;
        const row = Math.floor(i / cols);
        const home = { x: (col + 0.5) * cell - w / 2, y: trayBodyTop + (row + 0.5) * cell - h / 2 - 10 };
        const trayScale = Math.min(1, (cell - 36) / Math.max(dim.w * s, dim.h * s));
        return (
          <Piece
            key={it.id}
            id={it.id}
            kind={it.kind}
            s={s}
            home={home}
            trayScale={trayScale}
            size={{ w, h }}
            snapped={Boolean(placed[it.id])}
            onPickup={handlePickup}
            onDrop={handleDrop}
          />
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------- screen
type Phase = 'menu' | 'intro' | 'play' | 'done';

export default function TableSettingGame() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { width: sw, height: sh } = useWindowDimensions();

  const { muted, toggle: toggleSound } = useGameSound(true);
  const [phase, setPhase] = useState<Phase>('menu');
  const [levelIdx, setLevelIdx] = useState(0);
  const [mode, setMode] = useState<Mode>('guided');
  const [round, setRound] = useState(0);
  const [secs, setSecs] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [peek, setPeek] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [best, setBest] = useState<Record<string, number>>({});
  const [lastStars, setLastStars] = useState(0);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const storeKey = `tlequest_tsgame_${user?.id ?? 'guest'}`;
  useEffect(() => {
    SecureStore.getItemAsync(storeKey)
      .then((v) => v && setBest(JSON.parse(v)))
      .catch(() => {});
  }, [storeKey]);

  useEffect(() => {
    if (phase !== 'play') return;
    const t = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [phase, round]);

  useEffect(() => () => {
    if (peekTimer.current) clearTimeout(peekTimer.current);
  }, []);

  const level = LEVELS[levelIdx];

  // Back (button or gesture) inside a level returns to the list of table settings, like the header's back arrow.
  // Android: the system back button and back gesture both arrive here.
  useEffect(() => {
    if (phase === 'menu') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPhase('menu');
      return true;
    });
    return () => sub.remove();
  }, [phase]);
  // iOS: the edge swipe would leave the whole screen (and gets in the way of dragging pieces), so it is
  // turned off inside a level and works again on the list.
  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: phase === 'menu' });
  }, [navigation, phase]);

  function startLevel(idx: number) {
    playSfx('tap');
    setLevelIdx(idx);
    setPhase('intro');
  }

  function begin(m: Mode) {
    playSfx('tap');
    setMode(m);
    setSecs(0);
    setMistakes(0);
    setHints(0);
    setPeek(false);
    setShowSteps(false);
    setProgress({ done: 0, total: LEVELS[levelIdx].items.length });
    setRound((r) => r + 1);
    setPhase('play');
  }

  // the written steps of the level; in Challenge mode reading them counts as a peek
  function openSteps() {
    playSfx('tap');
    if (mode === 'challenge' && !showSteps) setHints((x) => x + 1);
    setShowSteps(true);
  }

  function doPeek() {
    if (peek) return;
    playSfx('tap');
    setHints((x) => x + 1);
    setPeek(true);
    peekTimer.current = setTimeout(() => setPeek(false), 3000);
  }

  const handleComplete = useCallback(() => {
    const st = starsFor(mode, mistakes, hints);
    setLastStars(st);
    playSfx('win');
    setPhase('done');
    setBest((prev) => {
      const next = { ...prev, [level.key]: Math.max(prev[level.key] || 0, st) };
      SecureStore.setItemAsync(storeKey, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, [mode, mistakes, hints, level.key, storeKey]);

  // ----- responsive board size: fits the screen height and width
  const cols = level.items.length > 16 ? 6 : level.items.length > 10 ? 5 : 4;
  const rows = Math.ceil(level.items.length / cols);
  // the level's steps are written under the board in Guided mode: leave room for them
  const stepsH = mode === 'guided' ? Math.ceil((level.blurb.length * 6.6) / Math.max(200, Math.min(sw - 24, 560))) * 17 + 6 : 0;
  const fixedH = insets.top + insets.bottom + 72 + 68 + 38 + stepsH; // header (title + up to 2 lines), info row, tip, steps
  const bwByH = (sh - fixedH - 36) / (CANVAS_H / CANVAS_W + rows / cols);
  const bw = Math.round(Math.max(240, Math.min(sw - 24, 560, bwByH)));

  const totalStars = Object.values(best).reduce((a, b) => a + b, 0);
  const maxStars = LEVELS.length * 3;
  const clearedLevels = LEVELS.filter((lv) => (best[lv.key] || 0) > 0).length;

  return (
    <View style={styles.screen}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
        <Defs>
          <LinearGradient id="tgBg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={BG_GRADIENT[0]} />
            <Stop offset="0.5" stopColor={BG_GRADIENT[1]} />
            <Stop offset="1" stopColor={BG_GRADIENT[2]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#tgBg)" />
      </Svg>

      {/* header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => (phase === 'menu' ? router.back() : setPhase('menu'))}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color={HEADER_TEXT} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>Table Setting Studio</Text>
          <Text style={styles.headerSub} numberOfLines={2}>
            {phase === 'menu' ? `${clearedLevels}/${LEVELS.length} settings cleared` : `Level ${levelIdx + 1} · ${level.title}`}
          </Text>
        </View>
        {phase !== 'menu' && (
          <View style={styles.modeTag}>
            <Text style={styles.modeTagText}>{mode === 'guided' ? 'GUIDED' : 'CHALLENGE'}</Text>
          </View>
        )}
        <TouchableOpacity
          onPress={toggleSound}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Turn sound on' : 'Turn sound off'}
        >
          <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color={HEADER_TEXT} />
        </TouchableOpacity>
      </View>

      {/* ---------------- menu ---------------- */}
      {phase === 'menu' && (
        <ScrollView contentContainerStyle={[styles.menuList, { paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.summaryBanner}>
            <View style={styles.summaryIconBox}>
              <Ionicons name="star" size={20} color={BROWN} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.summaryTitle}>{totalStars} / {maxStars} Stars Earned</Text>
              <Text style={styles.summarySub}>Drag each piece to its proper place on the mat.</Text>
            </View>
          </View>

          {LEVELS.map((lv, i) => {
            const st = best[lv.key] || 0;
            const statusLabel = st === 3 ? 'MASTERED' : st > 0 ? 'CLEARED' : 'NEW';
            return (
              <FadeIn key={lv.key} delay={i * 55}>
                <PressableScale style={styles.levelCard} onPress={() => startLevel(i)}>
                  <View style={[styles.levelNum, st > 0 && styles.levelNumCleared]}>
                    <Text style={styles.levelNumText}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={styles.levelTitleRow}>
                      <Text style={styles.levelTitle} numberOfLines={1}>{lv.title}</Text>
                      <View style={[styles.statusBadge, st === 3 && styles.statusBadgeGold, st > 0 && st < 3 && styles.statusBadgeGreen]}>
                        <Text style={styles.statusBadgeText}>{statusLabel}</Text>
                      </View>
                    </View>
                    <View style={styles.starRow}>
                      {[1, 2, 3].map((n) => (
                        <Ionicons key={n} name={n <= st ? 'star' : 'star-outline'} size={15} color={n <= st ? GOLD : '#C9B994'} />
                      ))}
                    </View>
                  </View>
                  <View style={styles.playBadge}>
                    <Ionicons name="play" size={15} color="#fff" />
                  </View>
                </PressableScale>
              </FadeIn>
            );
          })}
        </ScrollView>
      )}

      {/* ---------------- intro ---------------- */}
      {phase === 'intro' && (
        <View style={styles.centerWrap}>
          <FadeIn style={styles.introCard}>
            <View style={styles.badgePill}>
              <Text style={styles.introLevel}>LEVEL {levelIdx + 1} OF {LEVELS.length}</Text>
            </View>
            <Text style={styles.introTitle}>{level.title}</Text>
            <Text style={styles.introBlurb}>{level.blurb}</Text>

            <TouchableOpacity style={[styles.modeBtn, styles.guidedBtn]} onPress={() => begin('guided')} activeOpacity={0.86}>
              <View style={styles.modeIconCircle}>
                <Ionicons name="eye" size={18} color="#3A2B1A" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.modeBtnTitle}>Guided Mode</Text>
                <Text style={styles.modeBtnSub}>Pick up an item and its spot lights up with its name (up to 2 stars)</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#3A2B1A" />
            </TouchableOpacity>

            <TouchableOpacity style={[styles.modeBtn, styles.challengeBtn]} onPress={() => begin('challenge')} activeOpacity={0.86}>
              <View style={[styles.modeIconCircle, { backgroundColor: 'rgba(245, 185, 33, 0.22)' }]}>
                <Ionicons name="flame" size={18} color={GOLD} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modeBtnTitle, { color: '#fff' }]}>Challenge Mode</Text>
                <Text style={[styles.modeBtnSub, { color: 'rgba(255,255,255,0.82)' }]}>Set from memory · Earn up to 3 stars · Peek or Steps costs a star</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={GOLD} />
            </TouchableOpacity>
          </FadeIn>
        </View>
      )}

      {/* ---------------- play ---------------- */}
      {(phase === 'play' || phase === 'done') && (
        <View style={[styles.playWrap, { paddingBottom: insets.bottom + 8 }]}>
          <View style={[styles.infoRow, { width: bw }]}>
            <View style={styles.infoPill}>
              <Ionicons name="timer-outline" size={14} color={BROWN} />
              <Text style={styles.infoText}>{fmtTime(secs)}</Text>
            </View>
            <View style={styles.infoPill}>
              <Ionicons name="checkmark-circle" size={14} color={GREEN} />
              <Text style={styles.infoText}>{progress.done}/{progress.total}</Text>
            </View>
            <View style={{ flex: 1 }} />
            <TouchableOpacity
              style={styles.stepsBtn}
              onPress={openSteps}
              accessibilityRole="button"
              accessibilityLabel="Show how to set this table"
            >
              <Ionicons name="list" size={14} color={BROWN} />
              <Text style={styles.infoText}>Steps</Text>
            </TouchableOpacity>
            {mode === 'challenge' ? (
              <TouchableOpacity
                style={[styles.peekBtn, peek && { opacity: 0.65 }]}
                onPress={doPeek}
                disabled={peek}
                accessibilityRole="button"
              >
                <Ionicons name="bulb" size={14} color="#3A2B1A" />
                <Text style={styles.peekText}>{peek ? 'Showing…' : 'Peek'}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={styles.resetBtn}
              onPress={() => begin(mode)}
              accessibilityRole="button"
              accessibilityLabel="Restart"
            >
              <Ionicons name="refresh" size={16} color={BROWN} />
            </TouchableOpacity>
          </View>

          <Arena
            key={`${level.key}-${round}-${bw}`}
            level={level}
            mode={mode}
            bw={bw}
            cols={cols}
            peek={peek}
            onMistake={() => setMistakes((x) => x + 1)}
            onComplete={handleComplete}
            onProgress={(d, t) => setProgress({ done: d, total: t })}
          />

          {showSteps && (
            <TouchableOpacity
              style={styles.stepsOverlay}
              activeOpacity={1}
              onPress={() => setShowSteps(false)}
              accessibilityRole="button"
              accessibilityLabel="Close the steps"
            >
              <FadeIn style={[styles.stepsCard, { width: bw }]}>
                <View style={styles.stepsHead}>
                  <Text style={styles.stepsKicker}>LEVEL {levelIdx + 1} · HOW TO SET THIS TABLE</Text>
                  <Ionicons name="close" size={18} color={BROWN} />
                </View>
                <Text style={styles.stepsTitle}>{level.title}</Text>
                <Text style={styles.stepsBody}>{level.blurb}</Text>
                <Text style={styles.stepsFoot}>Tap anywhere to go back to the table.</Text>
              </FadeIn>
            </TouchableOpacity>
          )}

          <Text style={styles.tip} numberOfLines={2}>
            {mode === 'guided'
              ? 'Pick up an item: its spot lights up and shows its name.'
              : 'Place each item from memory · Peek or Steps costs a star.'}
          </Text>
          {mode === 'guided' && <Text style={[styles.tipSteps, { width: bw }]}>{level.blurb}</Text>}
        </View>
      )}

      {/* ---------------- done ---------------- */}
      {phase === 'done' && (
        <View style={styles.doneOverlay}>
          <FadeIn style={styles.introCard}>
            <View style={styles.badgePill}>
              <Text style={styles.introLevel}>TABLE READY!</Text>
            </View>
            <View style={styles.doneStars}>
              {[1, 2, 3].map((n) => (
                <Ionicons
                  key={n}
                  name={n <= lastStars ? 'star' : 'star-outline'}
                  size={38}
                  color={n <= lastStars ? GOLD : '#C9B994'}
                />
              ))}
            </View>
            <Text style={styles.introTitle}>{level.title}</Text>
            <Text style={styles.introBlurb}>
              Time {fmtTime(secs)} · {mistakes} {mistakes === 1 ? 'mistake' : 'mistakes'}
              {mode === 'challenge' ? ` · ${hints} ${hints === 1 ? 'peek' : 'peeks'}` : ''}
            </Text>

            {levelIdx < LEVELS.length - 1 && (
              <TouchableOpacity
                style={[styles.modeBtn, styles.guidedBtn, { justifyContent: 'center' }]}
                onPress={() => startLevel(levelIdx + 1)}
              >
                <Text style={styles.modeBtnTitle}>Next Level</Text>
                <Ionicons name="arrow-forward" size={17} color="#3A2B1A" />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.modeBtn, styles.challengeBtn, { justifyContent: 'center' }]}
              onPress={() => begin(mode)}
            >
              <Text style={[styles.modeBtnTitle, { color: '#fff' }]}>Play Again</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPhase('menu')} style={{ marginTop: 12 }}>
              <Text style={styles.linkText}>All Table Settings</Text>
            </TouchableOpacity>
          </FadeIn>
          <Confetti active />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG_GRADIENT[1] },
  header: {
    backgroundColor: HEADER_BG,
    paddingBottom: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: HEADER_TEXT },
  headerSub: { fontSize: 12, fontWeight: '700', color: HEADER_TEXT, opacity: 0.85, marginTop: 1 },
  modeTag: {
    backgroundColor: 'rgba(255,255,255,0.24)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  modeTagText: { fontSize: 9, fontWeight: '900', color: HEADER_TEXT, letterSpacing: 0.6 },

  // menu
  menuList: { paddingHorizontal: 16, paddingTop: 14, gap: 10, width: '100%', maxWidth: 600, alignSelf: 'center' },
  summaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFDF7',
    borderRadius: 18,
    padding: 12,
    marginBottom: 2,
    borderWidth: 1.5,
    borderColor: 'rgba(245, 185, 33, 0.45)',
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(92, 44, 22, 0.14)',
  },
  summaryIconBox: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTitle: { fontSize: 15, fontWeight: '900', color: BROWN },
  summarySub: { fontSize: 12, fontWeight: '600', color: MUTED, marginTop: 1 },

  levelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(92, 44, 22, 0.08)',
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(92, 44, 22, 0.14)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.09,
    shadowRadius: 7,
    elevation: 4,
  },
  levelNum: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F4EAD2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelNumCleared: { backgroundColor: GOLD },
  levelNumText: { fontSize: 15, fontWeight: '900', color: '#3A2B1A' },
  levelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  levelTitle: { fontSize: 14, fontWeight: '800', color: BROWN, flexShrink: 1 },
  statusBadge: {
    backgroundColor: '#F3EFE6',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 0,
  },
  statusBadgeGreen: { backgroundColor: '#DCFCE7' },
  statusBadgeGold: { backgroundColor: '#FEF3C7' },
  statusBadgeText: { fontSize: 9, fontWeight: '900', color: BROWN, letterSpacing: 0.4 },
  starRow: { flexDirection: 'row', gap: 2, marginTop: 4 },
  playBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // intro / done
  centerWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  doneOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(0,0,0,0.42)',
    zIndex: 200,
  },
  introCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFDF8',
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(92, 44, 22, 0.12)',
    borderBottomWidth: 4,
    borderBottomColor: 'rgba(92, 44, 22, 0.18)',
  },
  badgePill: {
    backgroundColor: '#FFEDD5',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  introLevel: { fontSize: 10, fontWeight: '900', color: ORANGE, letterSpacing: 1.1 },
  introTitle: { fontSize: 19, fontWeight: '900', color: BROWN, textAlign: 'center', marginTop: 8 },
  introBlurb: { fontSize: 13, color: MUTED, textAlign: 'center', marginTop: 6, marginBottom: 14, lineHeight: 18 },
  modeBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 8,
  },
  guidedBtn: {
    backgroundColor: GOLD,
    borderBottomWidth: 3,
    borderBottomColor: '#C58C0A',
  },
  challengeBtn: {
    backgroundColor: BROWN,
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(0,0,0,0.35)',
  },
  modeIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnTitle: { fontSize: 15, fontWeight: '900', color: '#3A2B1A' },
  modeBtnSub: { fontSize: 11, fontWeight: '600', color: '#3A2B1A', opacity: 0.85, marginTop: 1 },
  linkText: { color: MUTED, fontSize: 13, fontWeight: '800' },
  doneStars: { flexDirection: 'row', gap: 6, marginVertical: 10 },

  // play
  playWrap: { flex: 1, alignItems: 'center', paddingTop: 10 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  infoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(92, 44, 22, 0.12)',
  },
  infoText: { fontSize: 12, fontWeight: '800', color: BROWN },
  peekBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: GOLD,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 2,
    borderBottomColor: '#C58C0A',
  },
  peekText: { fontSize: 12, fontWeight: '900', color: '#3A2B1A' },
  resetBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(92, 44, 22, 0.12)',
  },
  stepsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(92, 44, 22, 0.12)',
  },
  stepsOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 150,
    alignItems: 'center',
    paddingTop: 52,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  stepsCard: {
    backgroundColor: '#FFFDF8',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: GOLD,
    borderBottomWidth: 4,
    borderBottomColor: 'rgba(92, 44, 22, 0.18)',
  },
  stepsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepsKicker: { flex: 1, fontSize: 10, fontWeight: '900', color: ORANGE, letterSpacing: 0.9 },
  stepsTitle: { fontSize: 17, fontWeight: '900', color: BROWN, marginTop: 4 },
  stepsBody: { fontSize: 14, color: BROWN, lineHeight: 20, marginTop: 6, fontWeight: '600' },
  stepsFoot: { fontSize: 11, color: MUTED, fontWeight: '700', marginTop: 10 },
  tipSteps: { fontSize: 12, color: BROWN, fontWeight: '600', marginTop: 4, textAlign: 'center', lineHeight: 17 },
  tip: { fontSize: 12, color: MUTED, fontWeight: '700', marginTop: 8, textAlign: 'center', paddingHorizontal: 20 },

  table: {
    backgroundColor: TABLE_COLOR,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: TABLE_RIM,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 9,
    elevation: 5,
  },
  tableInnerHighlight: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 16,
  },
  ghost: {
    position: 'absolute',
    zIndex: 1,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.92)',
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 4,
  },
  ghostDim: { opacity: 0.3 },
  ghostLit: {
    borderColor: GOLD,
    borderStyle: 'solid',
    borderWidth: 3,
    backgroundColor: 'rgba(245, 185, 33, 0.28)',
  },
  slotTag: {
    position: 'absolute',
    zIndex: 90,
    backgroundColor: '#FFFDF7',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1.5,
    borderColor: GOLD,
  },
  slotTagText: { fontSize: 11, fontWeight: '900', color: BROWN },
  hintToast: {
    position: 'absolute',
    top: 10,
    left: 12,
    zIndex: 95,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: GOLD,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  hintText: { flex: 1, fontSize: 12, fontWeight: '800', color: '#3A2B1A' },
  trayName: {
    position: 'absolute',
    zIndex: 1,
    textAlign: 'center',
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '800',
    color: BROWN,
    paddingHorizontal: 2,
  },
  ghostOptional: {
    borderColor: 'rgba(255, 224, 102, 0.9)',
    backgroundColor: 'rgba(245, 185, 33, 0.16)',
  },
  tray: {
    position: 'absolute',
    left: 0,
    backgroundColor: 'rgba(255, 253, 247, 0.84)',
    borderRadius: 18,
    zIndex: 0,
    borderWidth: 1.5,
    borderColor: 'rgba(92, 44, 22, 0.14)',
    overflow: 'hidden',
  },
  trayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingTop: 6,
  },
  trayHeaderText: {
    fontSize: 10,
    fontWeight: '900',
    color: BROWN,
    letterSpacing: 0.8,
  },
  piece: {
    position: 'absolute',
    left: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  pieceSnapped: {
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(21, 128, 61, 0.35)',
  },
  pieceDragging: Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 6 } },
    default: {},
  }) as object,
});