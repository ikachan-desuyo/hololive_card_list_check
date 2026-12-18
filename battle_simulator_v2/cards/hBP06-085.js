/** フェイバリットパソコン (hBP06-085) サポート・アイテム・LIMITED */
import { hasBloomLevel, nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-085',
  ai: {
    roleTags: ['search'],
    supportValue({ engine, player }) {
      const debuts = player.deck.filter((c) => c.kind === 'holomen' && hasBloomLevel(engine, c, 'Debut'));
      const hasPair = debuts.some((d) => player.deck.some((c) => c.kind === 'holomen' && c.buzz && nameIs(engine, c, d.name)));
      const hasBuzzGoods = player.deck.some((c) => c.kind === 'support' && (c.tags || []).includes('Buzzグッズ'));
      return (hasPair ? 30 : 0) + (hasBuzzGoods ? 8 : 0);
    },
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0,
    *run(ctx) {
      const debuts = ctx.deckCards((c) => c.kind === 'holomen' && ctx.isBloomLevel(c, 'Debut'));
      const pairableDebuts = debuts.filter((d) =>
        ctx.player.deck.some((c) => c.kind === 'holomen' && c.buzz && ctx.nameIs(c, d.name)));
      Object.defineProperty(pairableDebuts, '_fromDeck', { value: true, enumerable: false });
      const pickedDebut = yield ctx.chooseCard({
        cards: pairableDebuts,
        title: '手札に加えるDebutホロメンを選択（同名のBuzzホロメンとペアで取得）',
        optional: true,
        skipLabel: '見つからなかったことにする',
        deckSearch: true,
        displayCards: [...ctx.player.deck],
      });
      if (pickedDebut) {
        const buzzCands = ctx.deckCards((c) => c.kind === 'holomen' && c.buzz && ctx.nameIs(c, pickedDebut.name));
        const pickedBuzz = yield ctx.chooseCard({
          cards: buzzCands,
          title: `手札に加える〈${pickedDebut.name}〉のBuzzホロメンを選択`,
          optional: true,
          skipLabel: '見つからなかったことにする',
          deckSearch: true,
          displayCards: [...ctx.player.deck],
        });
        ctx.removeFromDeck(pickedDebut);
        ctx.flashReveal(pickedDebut);
        ctx.addToHand(pickedDebut, { reveal: true });
        if (pickedBuzz) {
          ctx.removeFromDeck(pickedBuzz);
          ctx.flashReveal(pickedBuzz);
          ctx.addToHand(pickedBuzz, { reveal: true });
        }
      }
      yield* ctx.searchDeckToHand({
        match: { kind: 'support', tag: 'Buzzグッズ' },
        count: 1,
        title: '手札に加える #Buzzグッズ を持つサポートカードを選択',
      });
    },
  },
};
