// mobile/src/constants/tableAssets.ts
// Objects cut from the 'Right Way to Set the Table' infographic (bowl, place card and mat are drawn to match) (assets/images/table-game), shared by the Table Setting Game and the Guide.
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
  // glassware and the teacup are your own PNGs (water_glass, champagne_flute, teacup_wsaucer)
  water_glass: require('../../assets/images/table-game/water_glass.png'),
  champagne_flute: require('../../assets/images/table-game/champagne_flute.png'),
  teacup: require('../../assets/images/table-game/teacup_wsaucer.png'),
  glass_red: require('../../assets/images/table-game/glass_red.png'),
  glass_white: require('../../assets/images/table-game/glass_white.png'),
  placecard: require('../../assets/images/table-game/placecard.png'),
  salt: require('../../assets/images/table-game/salt.png'),
  pepper: require('../../assets/images/table-game/pepper.png'),
  // the same cutlery lying down, for the dessert set and the butter knife
  spoon_h: require('../../assets/images/table-game/spoon_h.png'),
  fork_h: require('../../assets/images/table-game/fork_h.png'),
  knife_h: require('../../assets/images/table-game/knife_h.png'),
};

// natural size of each object in the 1024-wide illustration
export const SIZE: Record<string, { w: number; h: number }> = {
  plate: { w: 532, h: 504 },
  charger: { w: 532, h: 507 },
  bread: { w: 257, h: 243 },
  bowl: { w: 240, h: 240 },
  napkin: { w: 280, h: 500 },
  fork: { w: 66, h: 380 },
  knife: { w: 62, h: 470 },
  spoon: { w: 92, h: 365 },
  water_glass: { w: 190, h: 276 },
  champagne_flute: { w: 100, h: 300 },
  teacup: { w: 190, h: 158 },
  salt: { w: 84, h: 84 },
  pepper: { w: 84, h: 84 },
  spoon_h: { w: 365, h: 92 },
  fork_h: { w: 380, h: 66 },
  knife_h: { w: 470, h: 62 },
  glass_red: { w: 190, h: 299 },
  glass_white: { w: 190, h: 270 },
  placecard: { w: 190, h: 91 },
};

// the board is the illustration area that holds the placemat
export const CANVAS_W = 1024;
export const CANVAS_Y0 = 85;
export const CANVAS_H = 855;
export const MAT = { x: 13, y: 244, w: 998, h: 690 };
