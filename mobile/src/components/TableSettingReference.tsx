// mobile/src/components/TableSettingReference.tsx
// Sample table settings (flat, blueprint-style) for PRACTICE quests. The teacher chooses which ones a quest shows
// (Quest Builder). Students see them for a short familiarization when they start the quest, and can open them again
// to check their own setup before submitting. A quest with no reference selected shows nothing (e.g. assessment).
import React, { useEffect, useState } from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { T, COLORS, FONT } from '../theme/theme';
import { ReferenceSetupKey, setupByKey } from '../constants/referenceSetups';

export const FAMILIARIZE_SECONDS = 60;

const BROWN = T('#5C2C16');
const ORANGE = T('#EA580C');
const LINE = '#8A6A2A';

const BOWL_SETUPS: ReferenceSetupKey[] = ['napkin_rose', 'napkin_tucked'];

const Fork = () => <View style={[s.item, s.fork]} />;
const Knife = () => <View style={[s.item, s.knife]} />;
const Spoon = () => <View style={[s.item, s.spoon]} />;
const Plate = ({ children }: { children?: React.ReactNode }) => (
  <View style={s.plate}>{children ?? <View style={s.plateInner} />}</View>
);
const Napkin = ({ tall }: { tall?: boolean }) => <View style={tall ? s.napkinTall : s.napkinOn} />;

/** Flat top-down blueprint of one setup. `small` is used for the teacher's picker. */
export function TableSettingDiagram({ setup, small }: { setup: ReferenceSetupKey; small?: boolean }) {
  return (
    <View style={[s.mat, small && { transform: [{ scale: 0.34 }], width: 300, height: 260, justifyContent: 'center' }]}>
      {/* Glass is always at the upper right. A bowl (upper left) only appears in some setups, and is optional. */}
      <View style={s.topRow}>
        {BOWL_SETUPS.includes(setup) ? (
          <View style={s.bowl}><Text style={s.tagSmall}>Bowl (optional)</Text></View>
        ) : <View />}
        <View style={s.glass}><Text style={s.tag}>Glass</Text></View>
      </View>

      {setup === 'napkin_on_plate' && (
        <View style={s.row}>
          <View style={s.col}><Fork /><Text style={s.tag}>Fork</Text></View>
          <View style={s.col}><Plate><Napkin /></Plate><Text style={s.tag}>Plate + napkin</Text></View>
          <View style={s.col}><View style={s.pair}><Knife /><Spoon /></View><Text style={s.tag}>Knife · Spoon</Text></View>
        </View>
      )}

      {setup === 'napkin_rose' && (
        <View style={s.row}>
          <View style={s.col}><Fork /><Text style={s.tag}>Fork</Text></View>
          <View style={s.col}><Plate><View style={s.rose} /></Plate><Text style={s.tag}>Plate + shaped napkin</Text></View>
          <View style={s.col}><View style={s.pair}><Knife /><Spoon /></View><Text style={s.tag}>Knife · Spoon</Text></View>
        </View>
      )}

      {setup === 'fork_spoon_right' && (
        <View style={s.row}>
          <View style={s.col}><Napkin tall /><Text style={s.tag}>Napkin</Text></View>
          <View style={s.col}><Plate /><Text style={s.tag}>Plate</Text></View>
          <View style={s.col}><View style={s.pair}><Fork /><Spoon /></View><Text style={s.tag}>Fork · Spoon</Text></View>
        </View>
      )}

      {setup === 'tucked_beside_plate' && (
        <View style={s.row}>
          <View style={s.col}>
            <View style={s.napkinTall}><View style={s.pair}><View style={[s.item, s.forkSm]} /><View style={[s.item, s.spoonSm]} /></View></View>
            <Text style={s.tag}>{"Napkin with\nfork and spoon"}</Text>
          </View>
          <View style={s.col}><Plate /><Text style={s.tag}>Plate</Text></View>
        </View>
      )}

      {setup === 'napkin_left' && (
        <View style={s.row}>
          <View style={s.col}><Napkin tall /><Text style={s.tag}>Napkin</Text></View>
          <View style={s.col}><Fork /><Text style={s.tag}>Fork</Text></View>
          <View style={s.col}><Plate /><Text style={s.tag}>Plate</Text></View>
          <View style={s.col}><View style={s.pair}><Knife /><Spoon /></View><Text style={s.tag}>Knife · Spoon</Text></View>
        </View>
      )}

      {setup === 'cutlery_right' && (
        <View style={s.row}>
          <View style={s.col}><Napkin tall /><Text style={s.tag}>Napkin</Text></View>
          <View style={s.col}><Plate /><Text style={s.tag}>Plate</Text></View>
          <View style={s.col}><View style={s.pair}><Fork /><Knife /><Spoon /></View><Text style={s.tag}>{"Fork, Knife,\nSpoon"}</Text></View>
        </View>
      )}

      {setup === 'napkin_tucked' && (
        <View style={s.row}>
          <View style={s.col}>
            <Plate>
              <View style={s.tuckWrap}>
                <View style={s.tuckCutlery}><View style={[s.item, s.forkSm]} /><View style={[s.item, s.spoonSm]} /></View>
                <View style={s.napkinPocket} />
              </View>
            </Plate>
            <Text style={s.tag}>Fork + spoon in the napkin</Text>
          </View>
        </View>
      )}
    </View>
  );
}

interface Props {
  visible: boolean;
  onClose: () => void;
  /** The setups the teacher chose for this quest. */
  setups: string[];
  /** Seconds to familiarize. Omit for an untimed view that the student closes themselves. */
  seconds?: number;
}

export default function TableSettingReference({ visible, onClose, setups, seconds }: Props) {
  const list = setups.map(setupByKey).filter((x): x is NonNullable<ReturnType<typeof setupByKey>> => !!x);
  const [left, setLeft] = useState(seconds ?? 0);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (visible) setIndex(0);
    if (!visible || !seconds) return;
    setLeft(seconds);
    const id = setInterval(() => {
      setLeft((n) => {
        if (n <= 1) {
          clearInterval(id);
          onClose();
          return 0;
        }
        return n - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [visible, seconds]); // eslint-disable-line react-hooks/exhaustive-deps

  if (list.length === 0) return null;
  const current = list[Math.min(index, list.length - 1)];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.card}>
          <Text style={s.title}>Sample table setting</Text>
          <Text style={s.sub}>
            {seconds
              ? 'Take a moment to get familiar with the setup. This closes by itself, and you can open it again anytime.'
              : 'Use this as a general guide to check your own setup. Your teacher makes the final decision.'}
          </Text>

          {list.length > 1 ? (
            <View style={s.tabs}>
              {list.map((x, i) => (
                <TouchableOpacity key={x.key} onPress={() => setIndex(i)} style={[s.tab, i === index && s.tabOn]}>
                  <Text style={[s.tabText, i === index && s.tabTextOn]} numberOfLines={1}>{x.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          <TableSettingDiagram setup={current.key} />
          <Text style={s.caption}>{current.description}</Text>
          {seconds ? <Text style={s.timer}>Closing in {left}s</Text> : null}
          <TouchableOpacity style={s.btn} onPress={onClose} accessibilityRole="button">
            <Text style={s.btnText}>{seconds ? 'I am ready' : 'Close'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/** Chalkboard pill that opens the sample table setting (café style). `k` scales it with the screen. */
export function ReferenceButton({ onPress, k = 1 }: { onPress: () => void; k?: number }) {
  const z = (v: number) => Math.round(v * k);
  return (
    <TouchableOpacity
      style={[s.chalkPill, { minHeight: Math.max(44, z(44)), paddingHorizontal: z(16), gap: z(8) }]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel="View sample table setting"
    >
      <Ionicons name="restaurant-outline" size={z(18)} color={COLORS.goldLight} />
      <Text style={[s.chalkPillText, { fontSize: z(20), lineHeight: z(26) }]}>View sample table setting</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  chalkPill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', borderRadius: 999,
    backgroundColor: COLORS.chalkboard, borderWidth: 3, borderColor: COLORS.woodFrame,
    elevation: 5, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
  },
  chalkPillText: { fontFamily: FONT.chalk, color: COLORS.chalk, includeFontPadding: false },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#FFFBEB', borderRadius: 20, borderWidth: 2, borderColor: ORANGE, padding: 18, alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '900', color: ORANGE },
  sub: { fontSize: 12, color: '#666', textAlign: 'center', marginTop: 6, marginBottom: 12, lineHeight: 18 },
  caption: { fontSize: 12, color: '#666', textAlign: 'center', marginTop: 10, lineHeight: 18 },
  timer: { fontSize: 12, color: T('#8A6A2A'), fontWeight: '700', marginTop: 10 },
  btn: { backgroundColor: ORANGE, borderRadius: 10, paddingHorizontal: 26, paddingVertical: 10, marginTop: 12 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: 8 },
  linkText: { color: ORANGE, fontWeight: '700', fontSize: 12, textDecorationLine: 'underline' },

  tabs: { flexDirection: 'row', gap: 6, marginBottom: 10, width: '100%' },
  tab: { flex: 1, paddingVertical: 7, paddingHorizontal: 4, borderRadius: 10, borderWidth: 1, borderColor: '#E7DCC0', backgroundColor: '#fff', alignItems: 'center' },
  tabOn: { backgroundColor: ORANGE, borderColor: ORANGE },
  tabText: { fontSize: 10, fontWeight: '700', color: BROWN },
  tabTextOn: { color: '#fff' },

  mat: { width: '100%', backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: LINE, padding: 14, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 14, marginVertical: 10 },
  col: { alignItems: 'center' },
  plate: { width: 96, height: 96, borderRadius: 48, borderWidth: 2, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  plateInner: { width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderColor: LINE },
  item: { borderWidth: 2, borderColor: LINE, backgroundColor: '#FFF7D6' },
  fork: { width: 12, height: 72, borderRadius: 3 },
  knife: { width: 10, height: 72, borderRadius: 3 },
  spoon: { width: 14, height: 60, borderRadius: 7 },
  topRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  glass: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  bowl: { width: 58, height: 44, borderRadius: 22, borderWidth: 1.5, borderStyle: 'dashed', borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  tagSmall: { fontSize: 8, color: BROWN, fontWeight: '700', textAlign: 'center' },
  rose: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: LINE, backgroundColor: '#FFFBEB' },
  pair: { flexDirection: 'row', gap: 6 },
  napkinOn: { width: 34, height: 56, borderWidth: 2, borderColor: LINE, borderRadius: 4, backgroundColor: '#FFFBEB' },
  tuckWrap: { alignItems: 'center' },
  tuckCutlery: { flexDirection: 'row', gap: 4, marginBottom: -14, zIndex: 2 },
  forkSm: { width: 8, height: 40, borderRadius: 3 },
  spoonSm: { width: 10, height: 40, borderRadius: 5 },
  napkinPocket: { width: 46, height: 42, borderWidth: 2, borderColor: LINE, borderRadius: 4, backgroundColor: '#FFFBEB' },
  napkinTall: { width: 40, height: 90, borderWidth: 2, borderColor: LINE, borderRadius: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFBEB' },
  tag: { fontSize: 10, color: BROWN, fontWeight: '700', marginTop: 3, textAlign: 'center' },
});