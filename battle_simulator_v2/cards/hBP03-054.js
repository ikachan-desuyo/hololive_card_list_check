/** 常闇トワ (hBP03-054) 紫・1st */
export default {
  number: 'hBP03-054',
  ai: {
    roleTags: ['removal', 'disrupt'],
    confirmValue: () => -5,
  },
  collabEffect: {
    name: 'トワにしか出せない色',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        amount: 20,
        title: '特殊ダメージ20を与える相手ホロメンを選択（センターかコラボ）',
      });
    },
  },
  arts: {
    '大爆発させちゃうぜ！': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          match: (c) => ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('紫'),
          count: 4,
          optional: true,
          title: 'このホロメンの紫エール4枚をアーカイブして、相手のステージのエール1枚をエールデッキの下に戻しますか？',
        });
        if (!paid.paid) return;
        yield* ctx.returnCheerToCheerDeckBottom({
          from: 'stage',
          side: 'opp',
          count: 1,
        });
      },
    },
  },
};
