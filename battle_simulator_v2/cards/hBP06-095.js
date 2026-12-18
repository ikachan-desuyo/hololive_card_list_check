/** IDENTIFY -AREA 15- (hBP06-095) サポート・イベント・LIMITED */
import { EffectContext } from '../core/effects/context.js';

export default {
  number: 'hBP06-095',
  ai: { roleTags: ['search', 'finisher'], synergyWith: { tags: ['ID1期生'] } },
  support: {
    canUse(ctx) {
      const all = ctx.holomems('self');
      return all.length > 0 && all.every((e) => ctx.hasTag(e.top, 'ID1期生'))
        && (ctx.player.deck.length > 0 || ctx.player.cheerDeck.length === 0);
    },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', tag: 'ID1期生' },
        count: 2,
        title: '手札に加える #ID1期生 のホロメンを選択',
      });
      if (ctx.player.cheerDeck.length === 0) {
        const ownerIdx = ctx.playerIdx;
        ctx.addTurnModifier({
          kind: 'onSourceDown',
          ownerIdx,
          match: (h) => (h.stack[0].tags || []).includes('ID1期生'),
          onDown(engine, downedList) {
            const opp = engine.state.players[1 - ownerIdx];
            if (!(downedList || []).some((d) => opp && opp.center === d)) return;
            new EffectContext(engine, ownerIdx, {}).reduceOpponentLife(1);
            engine.log('IDENTIFY -AREA 15-: #ID1期生が相手センターをダウンさせた → 相手のライフ-1');
          },
          description: 'このターン、#ID1期生が相手センターをダウンさせた時 相手のライフ-1',
        });
      }
    },
  },
};
