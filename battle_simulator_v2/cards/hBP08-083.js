/**
 * 音乃瀬奏 (hBP08-083) 黄・2nd・HP190
 * ブルームエフェクト「テンション超アップ！」: 自エール総数<=相手ならアーカイブエール1〜2枚を自身へ送る
 * アーツ「奏オンステージ」(120+): 自エール総数>相手なら差×20
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

const stageCheerCount = (ctx, side) =>
  ctx.holomems(side).reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);

export default {
  number: 'hBP08-083',
  ai: { bloomValue: ({ engine, player }) => { const f = (side) => { const pl = engine.state.players[side === 'self' ? engine.state.players.indexOf(player) : 1 - engine.state.players.indexOf(player)]; return engine._stageHolomems(pl).reduce((s, h) => s + getEffectiveCheerCount(engine._effectContext(engine.state.players.indexOf(pl)), h), 0); }; return player.archive.some((c) => c.kind === 'cheer') && f('self') <= f('opp') ? 60 : 0; }, cheerGain: 2 },
  bloomEffect: {
    name: 'テンション超アップ！',
    *run(ctx) {
      if (stageCheerCount(ctx, 'self') > stageCheerCount(ctx, 'opp')) return;
      yield* ctx.sendCheerFromArchive({
        target: { self: true }, min: 1, max: 2, singleTarget: true,
        title: 'このホロメンに送るエールを選択',
      });
    },
  },
  arts: {
    '奏オンステージ': {
      dmgBonus: (ctx) => Math.max(0, stageCheerCount(ctx, 'self') - stageCheerCount(ctx, 'opp')) * 20,
    },
  },
};
