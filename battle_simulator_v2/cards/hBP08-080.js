/**
 * 音乃瀬奏 (hBP08-080) 黄・1st・HP170
 * ブルームエフェクト「ファイティングエール」: 自ステージエール総数>相手ならデッキから#ReGLOSS Debut1枚をステージへ (Q674)
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-080',
  ai: { bloomValue: ({ engine, player }) => { const f = (side) => { const pl = engine.state.players[side === 'self' ? engine.state.players.indexOf(player) : 1 - engine.state.players.indexOf(player)]; return engine._stageHolomems(pl).reduce((s, h) => s + getEffectiveCheerCount(engine._effectContext(engine.state.players.indexOf(pl)), h), 0); }; return player.deck.length > 0 && engine._stageCount(player) < 6 && f('self') > f('opp') ? 55 : 0; } },
  bloomEffect: {
    name: 'ファイティングエール',
    *run(ctx) {
      const selfCheers = ctx.holomems('self').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      const oppCheers = ctx.holomems('opp').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      if (selfCheers <= oppCheers) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: 'Debut', tag: 'ReGLOSS' },
        count: 1,
        title: 'ステージに出す #ReGLOSS Debutホロメンを選択（任意）',
      });
    },
  },
};
