/** 阿修羅＆羅刹 (hSD02-013) サポート・ツール */
import { nameIs, hasBloomLevel } from '../core/effects/matchers.js';

export default {
  number: 'hSD02-013',
  attached: {
    artsPlus(holomem, engine) {
      const isAyame = nameIs(engine, holomem?.stack?.[0], '百鬼あやめ');
      const is1stUp = hasBloomLevel(engine, holomem, '1st') || hasBloomLevel(engine, holomem, '2nd');
      return isAyame && is1stUp ? 20 : 10;
    },
  },
};
