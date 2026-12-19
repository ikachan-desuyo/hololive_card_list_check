/**
 * 音乃瀬奏 (hBP08-082) 黄・2nd・HP190
 * コラボエフェクト「めでたい日なのに……」: 自エール総数>相手なら自身アーツ+40
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-082',
  ai: { collabValue: ({ engine, player }) => { const f = (side) => { const pl = engine.state.players[side === 'self' ? engine.state.players.indexOf(player) : 1 - engine.state.players.indexOf(player)]; return engine._stageHolomems(pl).reduce((s, h) => s + getEffectiveCheerCount(engine._effectContext(engine.state.players.indexOf(pl)), h), 0); }; return f('self') > f('opp') ? 45 : 0; } },
  collabEffect: {
    name: 'めでたい日なのに……',
    *run(ctx) {
      const own = ctx.holomems('self').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      const opp = ctx.holomems('opp').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      if (own <= opp) return;
      yield* ctx.buffHolomems({
        select: 'self', kind: 'artsPlus', amount: 40,
        description: `このターンの間、${ctx.sourceHolomem.stack[0].name}のアーツ+40`,
      });
    },
  },
};
