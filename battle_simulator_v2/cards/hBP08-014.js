/**
 * IRyS (hBP08-014) 白・2nd・HP200
 * ブルームエフェクト「絶望に残った光」: 相手センターに特殊30、紫エール付きなら相手コラボにも特殊30
 * アーツ「プリズマティック・アンセム」(130+): 自身の紫エール1枚につき自全員アーツ+20
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-014',
  ai: { bloomValue: ({ engine, player, holomem }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; const i = engine.state.players.indexOf(player); const hasPurple = holomem && engine._effectContext(i).cheerCountOfColor(holomem, '紫') > 0; return (opp?.center ? 35 : 0) + (opp?.collab && hasPurple ? 25 : 0); } },
  bloomEffect: {
    name: '絶望に残った光',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 30 });
      if (ctx.sourceHolomem && ctx.cheerCountOfColor(ctx.sourceHolomem, '紫') > 0) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 30 });
      }
    },
  },
  arts: {
    'プリズマティック・アンセム': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        const purple = self ? getEffectiveCheerCount(ctx, self, (c) => ctx.cheerEffectiveColors(self, c).has('紫')) : 0;
        if (purple <= 0) return;
        yield* ctx.buffHolomems({
          target: {}, kind: 'artsPlus', amount: purple * 20,
          description: `このターンの間、自分のステージのホロメン全員のアーツ+${purple * 20}（紫エール${purple}枚）`,
        });
      },
    },
  },
};
