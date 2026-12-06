// mobile/src/config/features.ts
// Experimental features.
//
//   QUEST_MAP_ENABLED  the "Map" view on the student Quests tab (needs react-native-svg)
//
// It is ON by default in every build and in EAS Update bundles. Before, it was only on when __DEV__ was true or
// EXPO_PUBLIC_QUEST_MAP=1 was set, so the Map and its Map | List switch disappeared in the production profile and in
// `eas update` bundles (the environment variable of the build profile is not applied to an update).
// If a build has no native react-native-svg, the Quests screen already falls back to the normal list by itself.
// To switch the Map off on purpose, set EXPO_PUBLIC_QUEST_MAP=0 for that build.
export const QUEST_MAP_ENABLED: boolean = process.env.EXPO_PUBLIC_QUEST_MAP !== '0';