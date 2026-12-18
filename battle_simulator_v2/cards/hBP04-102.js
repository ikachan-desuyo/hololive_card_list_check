/** やめなー (hBP04-102) サポート・マスコット */
import { hasBloomLevel } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-102',
  ai: { roleTags: ['wall'], synergyWith: { tags: ['5期生'] } },
  attached: {
    artsPlus: () => 10,
    damageImmune(holomem, zone, engine, _kind, attacker) {
      if (zone !== 'back') return false;
      const is5ki = (holomem.stack[0].tags || []).includes('5期生');
      if (!is5ki || (!hasBloomLevel(engine, holomem, '1st') && !hasBloomLevel(engine, holomem, '2nd'))) return false;
      const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(holomem));
      if (ownerIdx < 0) return true;
      if (attacker) {
        const atkOwner = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(attacker));
        if (atkOwner >= 0) return atkOwner !== ownerIdx;
      }
      return engine.state.turnPlayer !== ownerIdx;
    },
  },
};
