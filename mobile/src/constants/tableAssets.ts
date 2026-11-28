// mobile/src/constants/tableAssets.ts
// Objects cut from the table-setting illustration (assets/images/table-game), shared by the Table Setting Game and the Guide.
import { ImageSourcePropType } from 'react-native';

export const IMG: Record<string, ImageSourcePropType> = {
  mat: require('../../assets/images/table-game/mat.png'),
  plate: require('../../assets/images/table-game/plate.png'),
  charger: require('../../assets/images/table-game/charger.png'),
  bread: require('../../assets/images/table-game/bread.png'),
  bowl: require('../../assets/images/table-game/bowl.png'),
  napkin: require('../../assets/images/table-game/napkin.png'),
  fork: require('../../assets/images/table-game/fork.png'),
  knife: require('../../assets/images/table-game/knife.png'),
  spoon: require('../../assets/images/table-game/spoon.png'),
  glass: require('../../assets/images/table-game/glass.png'),
  glass_red: require('../../assets/images/table-game/glass_red.png'),
  glass_white: require('../../assets/images/table-game/glass_white.png'),
  placecard: require('../../assets/images/table-game/placecard.png'),
};

// natural size of each object in the 1024-wide illustration
export const SIZE: Record<string, { w: number; h: number }> = {
  plate: { w: 532, h: 542 },
  charger: { w: 532, h: 542 },
  bread: { w: 257, h: 225 },
  bowl: { w: 240, h: 186 },
  napkin: { w: 248, h: 543 },
  fork: { w: 69, h: 451 },
  knife: { w: 57, h: 460 },
  spoon: { w: 94, h: 444 },
  glass: { w: 190, h: 297 },
  glass_red: { w: 190, h: 297 },
  glass_white: { w: 190, h: 297 },
  placecard: { w: 190, h: 91 },
};

// the board is the illustration area that holds the placemat
export const CANVAS_W = 1024;
export const CANVAS_Y0 = 85;
export const CANVAS_H = 855;
export const MAT = { x: 13, y: 244, w: 998, h: 690 };
