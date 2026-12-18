/**
 * 赤井はあと (hBP09-045) ホロメン・赤・2nd (HP: 200)
 * ブルームエフェクト「スイートはあちゃま」:
 *   サイコロを1回振る。奇数なら、相手のセンターホロメンに特殊ダメージ30を与える。
 *   偶数なら、自分のデッキを2枚引く。
 * アーツ「おいしいお菓子を作る！」(赤赤無 170):
 *   自分のアーカイブのDebut〈赤井はあと〉1枚をステージに出す。
 */
export default {
  number: 'hBP09-045',

  bloomEffect: {
    name: 'スイートはあちゃま',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        count: 1,
        branches: [
          {
            test: (v) => v % 2 === 1,
            *run(c) {
              yield* c.dealSpecialDamageTo({
                side: 'opp',
                target: { zone: 'center' },
                select: 'unique',
                amount: 30,
              });
            },
          },
          {
            test: (v) => v % 2 === 0,
            run(c) {
              c.draw(2);
            },
          },
        ],
      });
    },
  },

  arts: {
    'おいしいお菓子を作る！': {
      *run(ctx) {
        yield* ctx.recoverArchiveToStage({
          match: { kind: 'holomen', name: '赤井はあと', level: 'Debut' },
          count: 1,
          optional: false,
          title: 'ステージに出すアーカイブのDebut〈赤井はあと〉を選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['draw', 'removal', 'finisher', 'recycle'],
    synergyWith: { names: ['赤井はあと'], tags: ['1期生'] },
  },
};
