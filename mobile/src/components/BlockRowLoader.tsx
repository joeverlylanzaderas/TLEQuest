// mobile/src/components/BlockRowLoader.tsx
// Loading animation: five flat coloured blocks with a hard dark shadow. They lift up one after another
// like a wave, while the shadows stay in place. Use it where an ActivityIndicator was used:
//   <BlockLoader />   or   <BlockLoader size={28} label="Loading quests" />
import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, Easing, StyleSheet } from 'react-native';
import { motionReduced } from './Motion';

const COLORS = ['#F26462', '#F2C060', '#F2F0C0', '#8CBBAF', '#5E4A4F'];
const INK = '#231F20';
const STEP_MS = 140;     // each block starts this long after the one before it, always left to right
const BOUNCE_MS = 420;   // one up-and-down bounce
const REST_MS = 280;     // pause after the last block, then the wave starts again
const PERIOD_MS = (COLORS.length - 1) * STEP_MS + BOUNCE_MS + REST_MS;

// One shared clock (0 to 1) drives all five blocks, so their order can never drift or shuffle.
// Block i bounces between its start and end time, following a sine curve (smooth at the top and the bottom).
function bounceRange(i: number): { input: number[]; output: number[] } {
  const start = (i * STEP_MS) / PERIOD_MS;
  const len = BOUNCE_MS / PERIOD_MS;
  const input: number[] = [];
  const output: number[] = [];
  if (start > 0) { input.push(0); output.push(0); }
  const N = 10;
  for (let k = 0; k <= N; k++) {
    input.push(start + (len * k) / N);
    output.push(Math.sin(Math.PI * (k / N)));
  }
  input.push(1); output.push(0);
  return { input, output };
}

interface Props {
  /** Width and height of each block. */
  size?: number;
  /** Optional text under the blocks. It is also what a screen reader says. */
  label?: string;
}

export default function BlockLoader({ size = 22, label }: Props) {
  const clock = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (motionReduced()) return; // keep the blocks still when the phone asks for reduced motion
    const loop = Animated.loop(
      Animated.timing(clock, { toValue: 1, duration: PERIOD_MS, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [clock]);

  const ranges = useRef(COLORS.map((_, i) => bounceRange(i))).current;
  const offset = Math.max(3, Math.round(size * 0.14)); // how far the shadow sticks out to the left and down
  const gap = Math.round(size * 0.6);

  return (
    <View
      style={styles.wrap}
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? 'Loading'}
    >
      <View style={[styles.row, { gap, paddingLeft: offset, paddingBottom: offset, paddingTop: Math.round(size * 0.5) }]}>
        {COLORS.map((c, i) => (
          <View key={c} style={{ width: size, height: size }}>
            <View style={{ position: 'absolute', left: -offset, top: offset, width: size, height: size, backgroundColor: INK }} />
            <Animated.View
              style={{
                width: size,
                height: size,
                backgroundColor: c,
                transform: [{ translateY: clock.interpolate({ inputRange: ranges[i].input, outputRange: ranges[i].output.map((y) => -y * Math.round(size * 0.5)) }) }],
              }}
            />
          </View>
        ))}
      </View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  label: { marginTop: 14, fontSize: 13, fontWeight: '700', color: '#5C2C16' },
});
