/** フレンドリーパソコン (hBP05-074) サポート・アイテム */
import { hasBloomLevel } from '../core/effects/matchers.js';

const isUnlimitedDebut = (card, ctx) => hasBloomLevel(ctx?.engine, card, 'Debut')
  && (card.keywords || []).some((kw) => kw.subtype === 'エクストラ' && `${kw.name || ''}${kw.text || ''}`.includes('デッキに何枚でも入れられる'));

export default {
  number: 'hBP05-074',
  ai: {
    roleTags: ['search'],
    keepValue: ({ engine, player }) => (engine._stageCount(player) < 4 ? 65 : 30),
    discardCost: ({ engine, player }) => (engine._stageCount(player) < 4 ? -40 : 0),
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0 && ctx.engine._stageCount(ctx.player) < 6,
    *run(ctx) {
      const placed = yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', where: isUnlimitedDebut },
        max: 2,
        title: 'ステージに出すDebutホロメンを選択',
      });
      if (placed.length >= 2) {
        yield* ctx.returnCardsToDeck({
          from: 'hand',
          count: 1,
          dest: 'bottom',
          order: false,
          title: 'デッキの下に戻す手札を選択',
        });
      }
    },
  },
};
