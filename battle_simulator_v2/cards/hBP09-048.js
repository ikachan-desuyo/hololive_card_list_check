/**
 * ハコス・ベールズ (hBP09-048) ホロメン・赤・1st (HP: 160)
 * ブルームエフェクト「CHAOTIC INVITATION」:
 *   自分の推しホロメンが〈大空スバル〉なら、自分のデッキから、
 *   1st[〈大空スバル〉と〈ハコス・ベールズ〉]1枚ずつを公開し、手札に加える。
 *   そしてデッキをシャッフルする。
 * アーツ「ボクと楽しもうよ！」(無 30):
 *   サイコロを1回振る。奇数なら、相手のコラボホロメンに特殊ダメージ20を与える。
 */
export default {
  number: 'hBP09-048',

  bloomEffect: {
    name: 'CHAOTIC INVITATION',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '大空スバル')) return;
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { kind: 'holomen', name: '大空スバル', level: '1st' }, title: '1st〈大空スバル〉を選択' },
          { match: { kind: 'holomen', name: 'ハコス・ベールズ', level: '1st' }, title: '1st〈ハコス・ベールズ〉を選択' },
        ],
        reveal: true,
        shuffle: true,
      });
    },
  },

  arts: {
    'ボクと楽しもうよ！': {
      *run(ctx) {
        yield* ctx.rollDiceFlow({
          count: 1,
          branches: [
            {
              test: (v) => v % 2 === 1,
              *run(c) {
                yield* c.dealSpecialDamageTo({
                  side: 'opp',
                  target: { zone: 'collab' },
                  select: 'unique',
                  amount: 20,
                });
              },
            },
          ],
        });
      },
    },
  },

  ai: {
    roleTags: ['search', 'removal'],
    synergyWith: { names: ['大空スバル', 'ハコス・ベールズ'], tags: ['Promise'] },
    bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '大空スバル') && player.deck.length > 0 ? 44 : 0),
  },
};
