// mobile/app/(student)/(tabs)/_layout.tsx
import { View } from 'react-native';
import { COLORS } from '../../../src/theme/theme';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTabScreenOptions } from '../../../src/components/useTabScreenOptions';
import { FloatingTabBar } from '../../../src/components/FloatingTabBar';
import { BounceOnFocus } from '../../../src/components/Motion';

// Icons from the café designs (the active tab shows the filled version)
const STUDENT_ICONS = {
  quests: 'receipt-outline',
  submissions: 'camera-outline',
  home: 'home-outline',
  profile: 'person-outline',
};

export default function StudentTabsLayout() {
  const base = useTabScreenOptions();
  // dark wood behind the student screens (they are all café screens now), so switching tabs never flashes cream
  const screenOptions = { ...base, sceneStyle: { backgroundColor: COLORS.woodDark } };
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.woodDark }}>
    <Tabs
      backBehavior="history"
      screenOptions={screenOptions}
      tabBar={(props) => <FloatingTabBar {...props} icons={STUDENT_ICONS} hiddenRoutes={['progress']} />}
    >
      <Tabs.Screen
        name="quests"
        options={{
          title: 'Quests',
          tabBarIcon: ({ color, size, focused }) => (
            <BounceOnFocus focused={focused}>
            <Ionicons name="restaurant-outline" size={size} color={color} />
            </BounceOnFocus>
          ),
        }}
      />
      <Tabs.Screen
        name="submissions"
        options={{
          title: 'Submissions',
          tabBarIcon: ({ color, size, focused }) => (
            <BounceOnFocus focused={focused}>
            <Ionicons name="ribbon-outline" size={size} color={color} />
            </BounceOnFocus>
          ),
        }}
      />
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size, focused }) => (
            <BounceOnFocus focused={focused}>
            <Ionicons name="home-outline" size={size} color={color} />
            </BounceOnFocus>
          ),
        }}
      />
      {/* Progress is no longer used by students: the file stays, but it is hidden from the bar and nothing links to it */}
      <Tabs.Screen name="progress" options={{ href: null }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size, focused }) => (
            <BounceOnFocus focused={focused}>
            <Ionicons name="person-outline" size={size} color={color} />
            </BounceOnFocus>
          ),
        }}
      />
    </Tabs>
    </View>
  );
}