// mobile/src/theme/theme.ts
// Two app themes. The user picks one in Profile (student) or Settings (teacher).
//   default = Café: cream paper and chalkboards on dark wood, tablecloth red for actions
//   school  = blue / white / cream / yellow (school colors)
//
// The choice is saved on the phone and read when the app starts, so every
// screen gets the right colors from its first frame. A new choice is applied the
// next time the app is opened.
import * as SecureStore from 'expo-secure-store';
import { Platform, TextStyle, ViewStyle } from 'react-native';

export type ThemeKey = 'default' | 'school';

const STORE_KEY = 'tlequest_theme';

function readSavedTheme(): ThemeKey {
  try {
    return SecureStore.getItem(STORE_KEY) === 'school' ? 'school' : 'default';
  } catch {
    return 'default';
  }
}

/** The theme the app is showing right now (fixed until the app is reopened). */
export const activeTheme: ThemeKey = readSavedTheme();

/** Saves the user's choice. It is applied the next time the app is opened. */
export async function saveTheme(theme: ThemeKey): Promise<void> {
  try {
    await SecureStore.setItemAsync(STORE_KEY, theme);
  } catch {
    // ignore: the app keeps working with the current theme
  }
}

// default color -> school color (lowercase keys)
const SCHOOL: Record<string, string> = {
  '#f5b921': '#F2B84B', // gold      -> yellow
  '#f9c544': '#F2B84B',
  '#fbbf24': '#F2B84B',
  '#ea580c': '#1E4D8F', // orange    -> school blue
  '#5c2c16': '#18303D', // brown     -> navy
  '#7c2d12': '#18303D',
  '#3a2b1a': '#18303D',
  '#5c3a2e': '#2D4458',
  '#8a6a2a': '#5B6B7A', // muted     -> slate
  '#f5edd8': '#FAF6E8', // cream
  '#f2e4c4': '#EDE6CF',
  '#eadec9': '#E3DCC6',
  '#4a2e1d': '#18303D',
'#8a5a3a': '#5B6B7A',
'#b8895c': '#1E4D8F',
};

// original gold/brown/orange color -> Café color (lowercase keys).
// Screens still write the old hex codes inside T(); in the default theme they now come out Café.
const DEFAULT: Record<string, string> = {
  '#f5b921': '#E2A34A', // gold      -> café gold
  '#f9c544': '#F3C77A', // light gold-> chalk gold
  '#fbbf24': '#F3C77A',
  '#ea580c': '#B8322A', // orange    -> tablecloth red
  '#5c2c16': '#2B2118', // brown     -> ink
  '#7c2d12': '#8A2A22', // dark rust -> deep red
  '#3a2b1a': '#2B2118',
  '#5c3a2e': '#4A3C2C',
  '#8a6a2a': '#6B5A45', // muted     -> label brown
  '#f5edd8': '#FBF3E2', // cream     -> paper
  '#f2e4c4': '#F3E6CC',
  '#eadec9': '#E8DABE',
  '#4a2e1d': '#3A2418', // dark      -> dark wood
  '#8a5a3a': '#5E4E3B',
  '#b8895c': '#B7791F',
};

/** Returns the color for the active theme. Wrap any hard-coded hex with it: T('#EA580C'). */
export function T(hex: string): string {
  const key = hex.toLowerCase();
  if (activeTheme === 'default') return DEFAULT[key] ?? hex;
  return SCHOOL[key] ?? hex;
}

// Header bar (top of every tab): dark wood + cream text, or blue + white text.
export const HEADER_BG = activeTheme === 'school' ? '#1E4D8F' : '#3A2418';
export const HEADER_TEXT = activeTheme === 'school' ? '#FFFFFF' : '#FBF3E2';

// ------------------------------------------------------------------ default theme palette
// Named colors of the default (Café) theme, for screens built in the new design.
export const COLORS = {
  // actions
  red: '#B8322A', // main buttons, active pill, pins, unread dots
  redShadow: '#7A1E17', // the 3D edge under red buttons
  redLabel: '#8A2A22', // small caps labels ("STEP 1 OF 5")

  // paper
  paper: '#FBF3E2', // tickets, cards
  paperLight: '#F6E9D2', // round buttons, selected tab
  paperInset: '#F3E6CC', // thumbnails, inner boxes
  track: '#EADBBE', // empty part of progress bars
  disabled: '#E8DABE',
  dash: '#CDB894', // ticket tear lines
  divider: '#E3D2B2',

  // ink
  ink: '#2B2118',
  body: '#4A3C2C',
  muted: '#5E4E3B',
  label: '#6B5A45',
  faint: '#8A7A62',

  // wood + chalk
  woodDark: '#3A2418',
  woodFloor: '#4A2E1E',
  woodTrim: '#5B3A22',
  woodFrame: '#7A4E2C',
  woodSign: '#6B3F22',
  woodSignEdge: '#4A2A16',
  cork: '#C69C6D',
  chalkboard: '#2F3A33',
  chalk: '#F6E9D2',
  chalkMuted: '#C9D8C9',
  chalkPink: '#F4A7A0',
  chalkMint: '#A9D8C6',

  // status
  green: '#3E6B5E', // done, ticked
  greenDark: '#24443B',
  greenBright: '#3E8A5E',
  greenText: '#2F6B48',
  gold: '#E2A34A', // in progress, points
  goldLight: '#F3C77A', // chalk highlights, current step
  goldDark: '#B7791F',
  flagged: '#A45A0C',
  blue: '#3F6E9A', // teacher / reviewed
  locked: '#A89A82',
};

/** Avatar colors for classmates and group members. */
export const AVATAR_PALETTE = ['#B8322A', '#3E6B5E', '#B7791F', '#3F6E9A', '#8A4B6E', '#A45A0C', '#2F6B48', '#6B3F22'];

/** Font family names, loaded once in app/_layout.tsx. Don't also set fontWeight, or Android may fall back to the system font. */
export const FONT = {
  display: 'Fraunces_800ExtraBold', // titles
  displaySemi: 'Fraunces_600SemiBold',
  body: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  heavy: 'Nunito_800ExtraBold', // buttons, small caps labels
  chalk: 'CaveatBrush_400Regular', // chalk writing, handwritten notes
};

/** Soft drop shadow for paper on wood. */
export const paperShadow: ViewStyle = Platform.select({
  ios: { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 8 } },
  default: { elevation: 8 },
}) as ViewStyle;

/** Small caps label, e.g. "STEP 1 OF 5". */
export const smallCaps: TextStyle = {
  fontFamily: FONT.heavy,
  fontSize: 11,
  letterSpacing: 1.3,
  color: COLORS.redLabel,
};

/** Kept so older code that still calls it does nothing harmful. */
export async function syncTheme(): Promise<boolean> {
  return false;
}