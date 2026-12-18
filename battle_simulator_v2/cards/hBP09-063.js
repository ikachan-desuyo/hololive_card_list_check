/**
 * オーロ・クロニー (hBP09-063) ホロメン・青・1st (HP: 150)
 * ブルームエフェクト「Student of Time」[ターンに1回]:
 *   自分のデッキを下から1枚引く。
 * アーツ「Let's Study Together!」(青 30):
 *   自分のデッキから、[〈Boros〉か〈Kronies〉]1枚を自分の〈オーロ・クロニー〉に付ける。
 *   そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-063',

  bloomEffect: {
    name: 'Student of Time',
    oncePerTurn: true,
    *run(ctx) {
      yield* ctx.withOncePerTurn('hBP09-063:Student of Time', () => {
        ctx.drawFromBottom(1);
      });
    },
  },

  arts: {
    "Let's Study Together!": {
      *run(ctx) {
        yield* ctx.searchDeckToAttach({
          match: { name: ['Boros', 'Kronies'] },
          target: { name: 'オーロ・クロニー' },
          count: 1,
          reveal: true,
          shuffle: true,
          triggerAttach: true,
          title: '〈オーロ・クロニー〉に付ける〈Boros〉か〈Kronies〉を選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['draw', 'search'],
    synergyWith: { names: ['オーロ・クロニー', 'Boros', 'Kronies'], tags: ['Promise'] },
  },
};
