// mobile/src/components/CoverTile.tsx
// A home-screen tile with a cover picture on top and a frosted-glass panel under it for the title and description.
// The panel is the same picture, flipped and blurred, so its colours carry on from the bottom edge of the cover
// with no seam (no extra package needed: it uses the Image blurRadius that React Native already has).
import React from 'react';
import { View, Text, Image, StyleSheet, ImageSourcePropType } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { PressableScale } from './Motion';

interface Props {
  cover: ImageSourcePropType;
  title: string;
  subtitle: string;
  onPress: () => void;
  gradientId: string; // unique per tile (SVG gradient ids are shared on a screen)
  aspect?: number; // cover width / height
  titleColor?: string;
  subtitleColor?: string;
  radius?: number;
  accessibilityLabel?: string;
}

export default function CoverTile({
  cover,
  title,
  subtitle,
  onPress,
  gradientId,
  aspect = 4 / 3,
  titleColor = '#5C2C16',
  subtitleColor = '#7A5418',
  radius = 15,
  accessibilityLabel,
}: Props) {
  return (
    <PressableScale
      style={[styles.tile, { borderRadius: radius }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${title}. ${subtitle}`}
    >
      <Image source={cover} style={[styles.cover, { aspectRatio: aspect }]} resizeMode="cover" />

      <View style={styles.glass}>
        {/* the cover again, mirrored so its bottom edge meets the cover's bottom edge, then blurred */}
        <Image
          source={cover}
          blurRadius={22}
          resizeMode="cover"
          style={[styles.mirror, { aspectRatio: aspect }]}
        />
        {/* frost that starts clear at the seam and thickens toward the bottom */}
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
              <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity="0.26" />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.42" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>

        <Text style={[styles.title, { color: titleColor }]} numberOfLines={2}>{title}</Text>
        <Text style={[styles.sub, { color: subtitleColor }]} numberOfLines={2}>{subtitle}</Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  tile: { overflow: 'hidden', backgroundColor: '#FFF7E0' },
  cover: { width: '100%' },
  glass: { overflow: 'hidden', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, minHeight: 74 },
  mirror: { position: 'absolute', top: 0, left: 0, width: '100%', transform: [{ scaleY: -1 }] },
  title: { fontSize: 14, fontWeight: '900', lineHeight: 18 },
  sub: { fontSize: 11, fontWeight: '700', marginTop: 2, lineHeight: 15 },
});
