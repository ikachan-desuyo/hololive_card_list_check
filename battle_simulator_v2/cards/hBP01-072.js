/** ハコス・ベールズ (hBP01-072) 赤・Debut */
export default {
  number: 'hBP01-072',
  ai: { roleTags: ['removal'] },
  arts: {
    'WAZZUP!!': {
      *run(ctx) {
        if (ctx.cheerCountOfColor(ctx.sourceHolomem, '赤') === 0) return;
        yield* ctx.rollDiceFlow({
          optional: true,
          title: '「WAZZUP!!」: サイコロを1回振りますか？（奇数で相手コラボに特殊ダメージ20）',
          branches: [{
            test: (v) => v % 2 === 1,
            *run(c) {
              yield* c.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 20 });
            },
          }],
        });
      },
    },
  },
};
