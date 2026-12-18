/** ムーナ・ホシノヴァ (hBP01-088) 青・Debut */
const moonaArt = {
  *run(ctx) {
    yield* ctx.rollDiceFlow({
      optional: true,
      title: 'サイコロを1回振りますか？（偶数で相手バックに特殊ダメージ20）',
      branches: [{
        test: (v) => v % 2 === 0,
        *run(c) {
          yield* c.dealSpecialDamageTo({
            target: { zone: 'back' },
            amount: 20,
            noLifeOnDown: true,
            title: '特殊ダメージ20を与える相手のバックホロメンを選択',
          });
        },
      }],
    });
  },
};

export default {
  number: 'hBP01-088',
  arts: {
    'ムーン　ムーン　ムーナだよ！': moonaArt,
    // バリアント hBP01-088_02_C は半角スペース表記
    'ムーン ムーン ムーナだよ！': moonaArt,
  },
};
