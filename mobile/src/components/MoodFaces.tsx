// mobile/src/components/MoodFaces.tsx
// Face pieces for the "Review the app" screen (the five faces go from "strongly disagree" to "strongly agree"):
//   <FaceScale value={0..5} onPick={(n) => ...} labels={['Strongly disagree', ...]} />   a pill with five faces and a coloured bubble that slides to the chosen one
//   <MoodBlob level={0..5} size={150} />                                                  a big soft blob whose face and colour follow the chosen level
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Animated, TouchableOpacity, StyleSheet, LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Path, G, Defs, RadialGradient, Stop } from 'react-native-svg';
import { motionReduced } from './Motion';

export const MOOD_COLORS = ['#A855F7', '#F08A3C', '#B07A4C', '#F5B921', '#7FA652'];
const INK = '#3A2314';
const FAINT = '#CFC6B4';

/** A round face. level 1 = sleepy and sad ... 5 = big happy smile. */
export function Face({ level, size, color, ink = INK }: { level: number; size: number; color?: string; ink?: string }) {
  const l = Math.min(5, Math.max(1, level));
  const dots = (
    <>
      <Circle cx={14} cy={17} r={2.3} fill={ink} />
      <Circle cx={26} cy={17} r={2.3} fill={ink} />
    </>
  );
  const eyes =
    l === 1 ? <Path d="M10 17 Q14 21 18 17 M22 17 Q26 21 30 17" stroke={ink} strokeWidth={3} strokeLinecap="round" fill="none" />
    : l === 5 ? <Path d="M10 19 Q14 14 18 19 M22 19 Q26 14 30 19" stroke={ink} strokeWidth={3} strokeLinecap="round" fill="none" />
    : dots;
  const mouth =
    l <= 2 ? <Path d="M13 29 Q20 23 27 29" stroke={ink} strokeWidth={3.2} strokeLinecap="round" fill="none" />
    : l === 3 ? <Path d="M14 27 H26" stroke={ink} strokeWidth={3.2} strokeLinecap="round" fill="none" />
    : l === 4 ? <Path d="M13 25 Q20 33 27 25" stroke={ink} strokeWidth={3.2} strokeLinecap="round" fill="none" />
    : <Path d="M11 24 H29 Q28 33 20 33 Q12 33 11 24Z" fill={ink} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      {color ? <Circle cx={20} cy={20} r={19} fill={color} /> : null}
      <G>{eyes}{mouth}</G>
    </Svg>
  );
}

const TRACK_H = 56;
const BUBBLE = 44;
const PAD = 6;

export function FaceScale({ value, onPick, labels }: { value: number; onPick: (n: number) => void; labels?: string[] }) {
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const prev = useRef(0);
  const slot = w > 0 ? (w - 2 - PAD * 2) / 5 : 0;

  useEffect(() => {
    if (!w || !value) { prev.current = value; return; }
    const target = PAD + (value - 1) * slot + (slot - BUBBLE) / 2;
    if (motionReduced()) {
      x.setValue(target);
      pop.setValue(1);
    } else if (prev.current === 0) {
      x.setValue(target); // first answer: the bubble grows where the face is, it does not fly in from the side
      pop.setValue(0);
      Animated.spring(pop, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }).start();
    } else {
      Animated.spring(x, { toValue: target, friction: 7, tension: 90, useNativeDriver: true }).start();
    }
    prev.current = value;
  }, [value, w, slot, x, pop]);

  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const color = value ? MOOD_COLORS[value - 1] : 'transparent';

  return (
    <View>
      <View style={styles.track} onLayout={onLayout}>
        {[1, 2, 3, 4, 5].map((n) => (
          <TouchableOpacity
            key={n}
            style={styles.slot}
            activeOpacity={0.7}
            onPress={() => onPick(n)}
            accessibilityRole="button"
            accessibilityLabel={`${n}${labels?.[n - 1] ? ', ' + labels[n - 1] : ''}`}
            accessibilityState={{ selected: value === n }}
          >
            <Face level={n} size={30} ink={FAINT} />
          </TouchableOpacity>
        ))}
        {value > 0 && w > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.bubble,
              { backgroundColor: color, transform: [{ translateX: x }, { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] },
            ]}
          >
            <Face level={value} size={BUBBLE - 8} />
          </Animated.View>
        ) : null}
      </View>
      <Text style={[styles.label, value > 0 && { color: MOOD_COLORS[value - 1] === '#F5B921' ? '#B07A00' : MOOD_COLORS[value - 1] }]} numberOfLines={1}>
        {value > 0 ? labels?.[value - 1] ?? String(value) : ' '}
      </Text>
    </View>
  );
}

/** A big soft blob. It changes colour and face with the level and bounces when it changes. */
export function MoodBlob({ level, size = 150 }: { level: number; size?: number }) {
  const bounce = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (motionReduced()) return;
    bounce.setValue(0.82);
    Animated.spring(bounce, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
  }, [level, bounce]);

  const base = level ? MOOD_COLORS[level - 1] : '#D9CFB8';
  const gid = `blob${level}`;
  return (
    <Animated.View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', transform: [{ scale: bounce }] }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={gid} cx="38%" cy="32%" r="75%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.85" />
            <Stop offset="0.35" stopColor={base} stopOpacity="1" />
            <Stop offset="1" stopColor={base} stopOpacity="0.9" />
          </RadialGradient>
        </Defs>
        <Circle cx={50} cy={52} r={47} fill={base} opacity={0.22} />
        <Circle cx={50} cy={50} r={40} fill={`url(#${gid})`} />
      </Svg>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {level ? <Face level={level} size={size * 0.52} /> : <Face level={3} size={size * 0.52} ink="#B8AD94" />}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  track: { height: TRACK_H, borderRadius: TRACK_H / 2, backgroundColor: '#F6EFDD', borderWidth: 1, borderColor: '#EADEC9', flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD },
  slot: { flex: 1, height: TRACK_H, alignItems: 'center', justifyContent: 'center' },
  bubble: { position: 'absolute', left: 0, top: (TRACK_H - BUBBLE) / 2 - 1, width: BUBBLE, height: BUBBLE, borderRadius: BUBBLE / 2, alignItems: 'center', justifyContent: 'center' },
  label: { textAlign: 'center', fontSize: 12, fontWeight: '800', marginTop: 6, minHeight: 16 },
});
