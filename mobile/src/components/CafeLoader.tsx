// mobile/src/components/CafeLoader.tsx
// The café background (the same home-bg picture + dim as Home) with the app's loader on top.
// Use it wherever a screen shows its loader, so loading never flashes a plain brown screen:
//   if (isLoading) return <CafeLoader />;                 // whole screen
//   {isLoading ? <CafeLoader /> : <ScrollView …/>}         // fills the space it is given (flex: 1)
//   <CafeLoader overlay visible={isLoading} />             // covers the screen, fades out when done
// CafeBackdrop alone is the background without the loader.
import React, { useEffect, useRef, useState } from 'react';
import { View, Image, StyleSheet, useWindowDimensions, Animated, StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import BlockLoader from './BlockLoader';
import { motionReduced } from './Motion';
import { COLORS } from '../theme/theme';

export const CAFE_BG = require('../../assets/images/home-bg4.jpg');
const CAFE_BG_RATIO = (() => {
  const a = Image.resolveAssetSource(CAFE_BG);
  return a && a.width ? a.height / a.width : 16 / 9;
})();

/** The whole picture at full width (fixed), fading into dark wood: identical to Home's background. */
export function CafeBackdrop({ style }: { style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions();
  const h = width * CAFE_BG_RATIO;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: COLORS.woodDark, overflow: 'hidden' }, style]}>
      <View style={{ position: 'absolute', top: 0, left: 0, width, height: h }}>
        <Image source={CAFE_BG} style={{ width, height: h }} resizeMode="contain" fadeDuration={0} />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="cafeDim" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#24160E" stopOpacity="0.1" />
              <Stop offset="0.45" stopColor="#24160E" stopOpacity="0.3" />
              <Stop offset="1" stopColor={COLORS.woodDark} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#cafeDim)" />
        </Svg>
      </View>
    </View>
  );
}

interface Props {
  /** Cover the whole screen on top of everything and fade out when `visible` turns false. */
  overlay?: boolean;
  visible?: boolean;
  style?: StyleProp<ViewStyle>;
}

export default function CafeLoader({ overlay = false, visible = true, style }: Props) {
  const fade = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (!overlay) return;
    if (visible) {
      setMounted(true);
      fade.setValue(1);
      return;
    }
    if (motionReduced()) { setMounted(false); return; }
    Animated.timing(fade, { toValue: 0, duration: 260, useNativeDriver: true }).start(({ finished }) => {
      if (finished) setMounted(false);
    });
  }, [visible, overlay, fade]);

  if (overlay && !mounted) return null;

  return (
    <Animated.View
      pointerEvents={overlay && !visible ? 'none' : 'auto'}
      style={[overlay ? [StyleSheet.absoluteFill, { zIndex: 50 }] : { flex: 1 }, overlay && { opacity: fade }, style]}
    >
      <CafeBackdrop />
      <View style={styles.center}>
        <BlockLoader light size={44} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});