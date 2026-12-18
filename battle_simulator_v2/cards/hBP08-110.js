/**
 * Takodachi (hBP08-110) サポート・ファン
 * アーツ+10。[センター限定]相手センター/コラボを全色扱いにする (Q685-689)。〈一伊那尓栖〉のみ・何枚でも
 */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-110',
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '一伊那尓栖'),
    unlimited: true,
  },
  attached: { artsPlus: () => 10 },
  auraTreatedAllColors(src, target, engine) {
    if (engine._zoneOf(src) !== 'center') return false;
    const srcIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    const tgtIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(target));
    if (srcIdx < 0 || tgtIdx < 0 || tgtIdx === srcIdx) return false;
    const tz = engine._zoneOf(target);
    return tz === 'center' || tz === 'collab';
  },
};
