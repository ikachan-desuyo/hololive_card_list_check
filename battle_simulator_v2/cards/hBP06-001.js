/** ラオーラ・パンテーラ (hBP06-001) 推しホロメン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-001',
  ai: { roleTags: ['search', 'wall'], synergyWith: { names: ['ラオーラ・パンテーラ'] } },
  spOshiSkill: {
    name: 'BIG TROUBLE!!',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      return !engine._stageHolomems(p).some((h) => nameIs(engine, h.stack[0], 'ラオーラ・パンテーラ'));
    },
    ai: {
      value({ engine, player }) {
        return engine._stageHolomems(player).some((h) => nameIs(engine, h.stack[0], 'ラオーラ・パンテーラ')) ? 38 : -10;
      },
    },
    *run(ctx) {
      ctx.addTurnModifier({
        kind: 'noRestOnReset',
        duration: 'game',
        ownerIdx: ctx.playerIdx,
        match: (h) => nameIs(ctx.engine, h.stack[0], 'ラオーラ・パンテーラ'),
        description: 'このゲームの間、〈ラオーラ・パンテーラ〉全員はリセットステップでお休みしない',
      });
    },
  },
  oshiSkill: {
    name: 'BIG CAT means…',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return p.deck.length === 0 || !p.center || !nameIs(engine, p.center.stack[0], 'ラオーラ・パンテーラ') || !p.collab;
    },
    *run(ctx) {
      if (!ctx.player.center || !ctx.nameIs(ctx.player.center.stack[0], 'ラオーラ・パンテーラ')) return;
      const collabEntry = ctx.findHolomems('self', { zone: 'collab' })[0];
      if (!collabEntry) {
        ctx.shuffleDeck();
        return;
      }
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', sameNameAs: collabEntry },
        count: 1,
        title: `デッキから〈${collabEntry.top.name}〉1枚を公開して手札に加える`,
      });
    },
  },
};
