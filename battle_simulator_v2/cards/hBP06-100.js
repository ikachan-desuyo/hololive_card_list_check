/** Chattino (hBP06-100) サポート・マスコット */
import { hasBloomLevel, nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-100',
  ai: { roleTags: ['wall'], synergyWith: { names: ['ラオーラ・パンテーラ'] } },
  attached: {
    hpPlus(holomem, engine) {
      let n = 10;
      const is1stUp = hasBloomLevel(engine, holomem, '1st') || hasBloomLevel(engine, holomem, '2nd');
      if (nameIs(engine, holomem.stack[0], 'ラオーラ・パンテーラ') && is1stUp) {
        const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(holomem));
        if (owner && nameIs(engine, owner.oshi, 'ラオーラ・パンテーラ')) n += 20;
      }
      return n;
    },
  },
};
