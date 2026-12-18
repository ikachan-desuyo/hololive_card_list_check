/** 紫咲シオン (hBP02-005) 推しホロメン・紫 */
import { rollDie } from '../core/rng.js';

export default {
  number: 'hBP02-005',
  ai: { roleTags: ['removal'], synergyWith: { names: ['紫咲シオン'] } },
  onDiceRollOshiSkill: {
    cost: 1,
    title: '推しスキル「ねえ゛え゛え゛…」: サイコロを振り直す？（ホロパワー-1）',
    canUse(engine, idx, info) {
      return !!info.roller && engine._nameIs(info.roller.stack[0], '紫咲シオン');
    },
    apply(engine) {
      const v = rollDie(engine.rng);
      engine.log(`推しスキル「ねえ゛え゛え゛…」: サイコロを振り直し → ${v}`);
      return v;
    },
  },
  onArtsUseOshiSkills: [{
    cost: 2,
    sp: true,
    title: 'SP推しスキル「シオンのすごい魔法」: 相手センターへエール数×50の特殊ダメージ？（ホロパワー-2）',
    canUse(engine, idx, info) {
      const sh = info.sourceHolomem;
      const p = engine.state.players[idx];
      if (!sh || sh !== p.center || !engine._hasColor(sh, '紫')) return false;
      return !!engine.state.players[1 - idx].center;
    },
    *run(ctx) {
      const centerEntry = ctx.holomems('opp', { zone: 'center' })[0];
      if (!centerEntry) return;
      const cheerCount = centerEntry.holomem.cheers.length;
      const amount = 50 * cheerCount;
      ctx.log(`シオンのすごい魔法: 相手センターのエール${cheerCount}枚 → 特殊ダメージ${amount}`);
      if (amount > 0) yield* ctx.dealSpecialDamage(centerEntry, amount);
    },
  }],
};
