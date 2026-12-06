// mobile/src/components/MateoPoses.ts
// Mateo, the head waiter who guides students through the app. One small picture per pose
// (assets/images/mateo/, see the first-time guide and the guided tour).
export const MATEO = {
  welcome: require('../../assets/images/mateo/mateo-welcome.png'), // holding a tray (first-time welcome)
  greeting: require('../../assets/images/mateo/mateo-greeting.png'), // open hand, towel on his arm
  home: require('../../assets/images/mateo/mateo-home.png'),
  presenting: require('../../assets/images/mateo/mateo-presenting.png'),
  medal: require('../../assets/images/mateo/mateo-medal.png'),
  guiding: require('../../assets/images/mateo/mateo-guiding.png'),
  pen: require('../../assets/images/mateo/mateo-pen.png'),
  camera: require('../../assets/images/mateo/mateo-camera.png'),
  pointingMe: require('../../assets/images/mateo/mateo-pointing-me.png'),
  pointing: require('../../assets/images/mateo/mateo-pointing.png'),
  photo: require('../../assets/images/mateo/mateo-profile-icon.png'),
  openHand: require('../../assets/images/mateo/mateo-open-hand.png'),
  tablet: require('../../assets/images/mateo/mateo-tablet.png'), // tablet + table of wares
  gameGuide: require('../../assets/images/mateo/mateo-game-guide.png'), // pointing to the side (practice kitchen)
  thinking: require('../../assets/images/mateo/mateo-thinking.png'),
  waving: require('../../assets/images/mateo/mateo-waving.png'), // "you're ready", start game sign
};

export type MateoPose = keyof typeof MATEO;