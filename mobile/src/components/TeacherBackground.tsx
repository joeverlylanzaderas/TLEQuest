// mobile/src/components/TeacherBackground.tsx
import React from 'react';
import { Dimensions, StyleSheet, View, useColorScheme } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { activeTheme } from '../theme/theme';

type PaletteMode = 'light' | 'school' | 'dark';

interface HorizonPalette {
  sky: [string, string, string];
  sun: [string, string, string];
  sunHalo: [string, string];
  backHill: [string, string];
  midHill: [string, string];
  frontMistTop: string;
  lowerGround: [string, string, string];
}

const PALETTES: Record<PaletteMode, HorizonPalette> = {
  // Warm cream sky -> coral-peach sun & hills -> parchment cream (#F5EDD8) mist & lower ground for card contrast
  light: {
    sky: ['#FDF6EF', '#FCECE2', '#FADCD0'],
    sun: ['#FFC196', '#FA8768', '#F26449'],
    sunHalo: ['rgba(255, 168, 130, 0.36)', 'rgba(255, 168, 130, 0)'],
    backHill: ['#F9A78E', '#F4886D'],
    midHill: ['#FBB8A3', '#F7997F'],
    frontMistTop: '#F5EDD8',
    lowerGround: ['#F5EDD8', '#F5EDD8', '#EFE4C8'],
  },

  // School theme variant (crisp morning sky -> periwinkle-gold sun & hills -> warm parchment mist so white cards pop)
  school: {
    sky: ['#F4F8FE', '#E6F0FC', '#D6E6FA'],
    sun: ['#FFE09E', '#93C5FD', '#4F86E8'],
    sunHalo: ['rgba(110, 168, 254, 0.32)', 'rgba(110, 168, 254, 0)'],
    backHill: ['#A5C8F8', '#7CAEF4'],
    midHill: ['#BFD9FB', '#96BEF6'],
    frontMistTop: '#F5EDD8',
    lowerGround: ['#F5EDD8', '#F2EAD6', '#ECE3CC'],
  },

  // Ready for future dark mode (deep twilight sky -> glowing terracotta-amber horizon -> midnight mist)
  dark: {
    sky: ['#14100E', '#1E1513', '#2B1B18'],
    sun: ['#F59E6C', '#C9543E', '#7C2D24'],
    sunHalo: ['rgba(217, 102, 74, 0.28)', 'rgba(217, 102, 74, 0)'],
    backHill: ['#4E2722', '#331916'],
    midHill: ['#63312A', '#3D1E1B'],
    frontMistTop: '#1A1615',
    lowerGround: ['#1A1615', '#141316', '#100F12'],
  },
};

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const SUN_SIZE = Math.min(SCREEN_W * 0.64, 260);

export function TeacherBackground({
  forceMode,
}: {
  forceMode?: PaletteMode;
}) {
  const systemScheme = useColorScheme();

  const resolvedMode: PaletteMode =
    forceMode ??
    ((activeTheme as string) === 'dark'
      ? 'dark'
      : activeTheme === 'school'
        ? 'school'
        : systemScheme === 'dark' && (activeTheme as string) === 'auto'
          ? 'dark'
          : 'light');

  const p = PALETTES[resolvedMode];

  return (
    <View pointerEvents="none" style={styles.root}>
      {/* 1. Warm Cream / Morning Sky */}
      <LinearGradient
        colors={p.sky}
        locations={[0, 0.55, 1]}
        start={{ x: 0.3, y: 0 }}
        end={{ x: 0.7, y: 1 }}
        style={styles.skyLayer}
      />

      {/* 2. Soft Ambient Sun Halo */}
      <LinearGradient
        colors={p.sunHalo}
        locations={[0, 1]}
        start={{ x: 0.5, y: 0.2 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.sunHalo}
      />

      {/* 3. Back Layered Coral / Salmon Hills (Left & Right) */}
      <View style={styles.backHillLeftWrap}>
        <LinearGradient
          colors={p.backHill}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View style={styles.backHillRightWrap}>
        <LinearGradient
          colors={p.backHill}
          start={{ x: 0.8, y: 0 }}
          end={{ x: 0.2, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* 4. Glowing Peach-to-Coral Sun Orb */}
      <View style={styles.sunOrbWrap}>
        <LinearGradient
          colors={p.sun}
          locations={[0, 0.48, 1]}
          start={{ x: 0.22, y: 0.12 }}
          end={{ x: 0.82, y: 0.92 }}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* 5. Mid Translucent Terracotta Wave Ridges */}
      <View style={styles.midHillLeftWrap}>
        <LinearGradient
          colors={p.midHill}
          start={{ x: 0.3, y: 0 }}
          end={{ x: 0.7, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View style={styles.midHillRightWrap}>
        <LinearGradient
          colors={p.midHill}
          start={{ x: 0.7, y: 0 }}
          end={{ x: 0.3, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* 6. Soft Translucent Mist Veil Overlapping Bottom of the Sun */}
      <View
        style={[
          styles.translucentMistLeft,
          { backgroundColor: p.frontMistTop, opacity: 0.52 },
        ]}
      />
      <View
        style={[
          styles.translucentMistRight,
          { backgroundColor: p.frontMistTop, opacity: 0.58 },
        ]}
      />

      {/* 7. Foreground Rolling Mist Crest */}
      <View
        style={[
          styles.foregroundCrestLeft,
          { backgroundColor: p.frontMistTop },
        ]}
      />
      <View
        style={[
          styles.foregroundCrestRight,
          { backgroundColor: p.frontMistTop },
        ]}
      />

      {/* 8. Clean Lower Ground (#F5EDD8 Parchment Cream) */}
      <LinearGradient
        colors={p.lowerGround}
        locations={[0, 0.55, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.lowerGround}
      />
    </View>
  );
}

const HORIZON_Y = Math.round(SCREEN_H * 0.21);

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  skyLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: HORIZON_Y + SUN_SIZE + 40,
  },
  sunHalo: {
    position: 'absolute',
    top: HORIZON_Y - 34,
    alignSelf: 'center',
    width: SUN_SIZE + 90,
    height: SUN_SIZE + 90,
    borderRadius: (SUN_SIZE + 90) / 2,
  },

  // Back hills flanking the sun
  backHillLeftWrap: {
    position: 'absolute',
    top: HORIZON_Y + 18,
    left: -SCREEN_W * 0.26,
    width: SCREEN_W * 0.78,
    height: 190,
    borderTopLeftRadius: 140,
    borderTopRightRadius: 180,
    overflow: 'hidden',
    transform: [{ rotate: '12deg' }],
    opacity: 0.88,
  },
  backHillRightWrap: {
    position: 'absolute',
    top: HORIZON_Y + 12,
    right: -SCREEN_W * 0.26,
    width: SCREEN_W * 0.8,
    height: 195,
    borderTopLeftRadius: 180,
    borderTopRightRadius: 140,
    overflow: 'hidden',
    transform: [{ rotate: '-13deg' }],
    opacity: 0.88,
  },

  // Central sun orb
  sunOrbWrap: {
    position: 'absolute',
    top: HORIZON_Y,
    alignSelf: 'center',
    width: SUN_SIZE,
    height: SUN_SIZE,
    borderRadius: SUN_SIZE / 2,
    overflow: 'hidden',
  },

  // Mid wave hills
  midHillLeftWrap: {
    position: 'absolute',
    top: HORIZON_Y + SUN_SIZE * 0.34,
    left: -SCREEN_W * 0.18,
    width: SCREEN_W * 0.74,
    height: 170,
    borderTopLeftRadius: 130,
    borderTopRightRadius: 160,
    overflow: 'hidden',
    transform: [{ rotate: '8deg' }],
    opacity: 0.82,
  },
  midHillRightWrap: {
    position: 'absolute',
    top: HORIZON_Y + SUN_SIZE * 0.30,
    right: -SCREEN_W * 0.18,
    width: SCREEN_W * 0.76,
    height: 175,
    borderTopLeftRadius: 165,
    borderTopRightRadius: 130,
    overflow: 'hidden',
    transform: [{ rotate: '-9deg' }],
    opacity: 0.82,
  },

  // Translucent mist overlapping the lower sun
  translucentMistLeft: {
    position: 'absolute',
    top: HORIZON_Y + SUN_SIZE * 0.62,
    left: -SCREEN_W * 0.14,
    width: SCREEN_W * 0.76,
    height: 150,
    borderTopLeftRadius: 150,
    borderTopRightRadius: 170,
    transform: [{ rotate: '6deg' }],
  },
  translucentMistRight: {
    position: 'absolute',
    top: HORIZON_Y + SUN_SIZE * 0.56,
    right: -SCREEN_W * 0.14,
    width: SCREEN_W * 0.78,
    height: 155,
    borderTopLeftRadius: 170,
    borderTopRightRadius: 150,
    transform: [{ rotate: '-7deg' }],
  },

  // Solid foreground wave crest
  foregroundCrestLeft: {
    position: 'absolute',
    top: HORIZON_Y + SUN_SIZE * 0.78,
    left: -SCREEN_W * 0.12,
    width: SCREEN_W * 0.74,
    height: 150,
    borderTopLeftRadius: 140,
    borderTopRightRadius: 180,
    transform: [{ rotate: '5deg' }],
  },
  foregroundCrestRight: {
    position: 'absolute',
    top: HORIZON_Y + SUN_SIZE * 0.75,
    right: -SCREEN_W * 0.12,
    width: SCREEN_W * 0.76,
    height: 150,
    borderTopLeftRadius: 180,
    borderTopRightRadius: 140,
    transform: [{ rotate: '-5deg' }],
  },

  // Lower body with warm parchment cream (#F5EDD8)
  lowerGround: {
    position: 'absolute',
    top: HORIZON_Y + SUN_SIZE * 0.92,
    left: 0,
    right: 0,
    bottom: 0,
  },
});