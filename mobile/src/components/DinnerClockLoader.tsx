// mobile/src/components/DinnerClockLoader.tsx
// Loading animation: a plate with a fork and a knife turning like clock hands (the fork fast, the knife slow).
// The caption "Setting the table" counts its dots one after another, like the place setting row.
//   <DinnerClockLoader />     <DinnerClockLoader size={20} label="Loading quests" />     <DinnerClockLoader label={null} />
//   <DinnerClockLoader light />   cream caption for dark (café) backgrounds
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Animated, Easing, StyleSheet } from 'react-native';
import Svg, { Circle, Path, G } from 'react-native-svg';
import { motionReduced } from './Motion';
import { FONT } from '../theme/theme';

const INK = '#231F20';
const TOMATO = '#F26462';
const PLUM = '#5E4A4F';
const FORK_MS = 1800;
const KNIFE_MS = 7200;
const DOT_MS = 350;

const FORK_PATH = 'M2 0h2v14a3 3 0 0 0 6 0V0h2v14a5 5 0 0 1-4 4.9V53a3 3 0 0 1-6 0V18.9A5 5 0 0 1 2 14zM6 0h2v14H6z';
const KNIFE_PATH = 'M5 0c6 2 8 11 8 24H5zM5 24h8v28a4 4 0 0 1-8 0z';

interface Props {
  /** Size control. The plate is about 2.8 times this wide. Default 40 gives a 112 pt plate. */
  size?: number;
  /** Light caption for dark backgrounds (the café screens). */
  light?: boolean;
  /** Text under the plate. Leave it out for "Loading", or pass null to hide the text. */
  label?: string | null;
}

function useSpin(ms: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (motionReduced()) return;
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v, ms]);
  return v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
}

export default function DinnerClockLoader({ size = 40, label, light = false }: Props) {
  const D = Math.round(size * 2.8);
  const forkSpin = useSpin(FORK_MS);
  const knifeSpin = useSpin(KNIFE_MS);
  const text = label === undefined ? 'Loading' : label;

  // the dots count up: none, one, two, three, then start again (still at three when motion is reduced)
  const [dots, setDots] = useState(motionReduced() ? 3 : 0);
  useEffect(() => {
    if (motionReduced()) return;
    const t = setInterval(() => setDots((d) => (d + 1) % 4), DOT_MS);
    return () => clearInterval(t);
  }, []);

  return (
    <View style={styles.wrap} accessibilityRole="progressbar" accessibilityLabel={text ?? 'Loading'}>
      <View style={{ width: D, height: D }}>
        <Svg width={D} height={D} viewBox="0 0 100 100">
          <Circle cx={50} cy={50} r={46} fill="#FFFFFF" stroke={INK} strokeWidth={3} />
          <Circle cx={50} cy={50} r={34} fill="none" stroke={TOMATO} strokeWidth={3} strokeDasharray="2 7" strokeLinecap="round" />
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: knifeSpin }] }]}>
          <Svg width={D} height={D} viewBox="0 0 100 100">
            <G transform="translate(46.75 24) scale(0.464)"><Path d={KNIFE_PATH} fill={PLUM} /></G>
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: forkSpin }] }]}>
          <Svg width={D} height={D} viewBox="0 0 100 100">
            <G transform="translate(45.5 14) scale(0.643)"><Path d={FORK_PATH} fill={INK} /></G>
          </Svg>
        </Animated.View>
        <Svg width={D} height={D} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
          <Circle cx={50} cy={50} r={4.5} fill={TOMATO} stroke={INK} strokeWidth={2} />
        </Svg>
      </View>
      {text ? (
        <View style={[styles.captionRow, { marginTop: Math.round(size * 0.45) }]}>
          <Text style={[styles.caption, light && styles.captionLight, { fontSize: Math.round(size * 0.45) }]}>{text}</Text>
          {[1, 2, 3].map((n) => (
            <Text key={n} style={[styles.caption, light && styles.captionLight, { fontSize: Math.round(size * 0.45), opacity: dots >= n ? 1 : 0 }]}>.</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  captionRow: { flexDirection: 'row' },
  caption: { fontFamily: FONT.heavy, letterSpacing: 0.4, color: '#5C2C16' },
  captionLight: {
    color: '#FBF3E2',
    textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
  },
});