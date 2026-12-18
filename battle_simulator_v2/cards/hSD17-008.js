/** 星街すいせい (hSD17-008) 青・1st・HP140 */
export default {
  number: 'hSD17-008',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      ctx.draw(1);
    },
  },
  arts: {
    'あなたの一番星': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, amount: 10, title: '特殊ダメージ10を与える相手のバックホロメンを選択' });
      },
    },
  },
};
