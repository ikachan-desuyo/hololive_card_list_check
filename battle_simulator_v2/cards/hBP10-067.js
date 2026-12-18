/** 一伊那尓栖 2nd（hBP10-067） */
import { COLORLESS, COLORS } from '../core/constants.js';

function allOppDiffColorFromOshi(eng, opp) {
  const holos = eng._stageHolomems(opp);
  if (holos.length === 0 || !opp.oshi) return false;
  const oshiCol = opp.oshi.color || '';
  const oshiColors = oshiCol && oshiCol !== COLORLESS ? COLORS.filter((c) => oshiCol.includes(c)) : [];
  return holos.every((h) => {
    if (eng._isTreatedAllColors(h)) return true;
    const col = h.stack[0]?.color || '';
    if (!col || col === COLORLESS) return false;
    const hc = COLORS.filter((c) => col.includes(c));
    return hc.some((c) => !oshiColors.includes(c));
  });
}

export default {
  number: 'hBP10-067',
  artTargetExtraTargets(_h, eng, opp) {
    if (!allOppDiffColorFromOshi(eng, opp)) return [];
    return opp.back
      .map((bh, index) => (bh && eng._hasBloomLevel(bh, '2nd') ? { zone: 'back', index } : null))
      .filter(Boolean);
  },
  arts: {
    '縦横無尽な触手': {
      *run(ctx) {
        if (allOppDiffColorFromOshi(ctx.engine, ctx.opponent)) {
          yield* ctx.dealSpecialDamageTo({ target: null, amount: 50 });
        }
      },
    },
  },
  ai: { roleTags: ['removal', 'finisher'], synergyWith: { names: ['一伊那尓栖'] } },
};
