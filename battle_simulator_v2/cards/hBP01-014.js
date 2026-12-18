/** 天音かなた (hBP01-014) 白・2nd */
export default {
  number: 'hBP01-014',
  ai: { roleTags: ['removal', 'finisher'] },
  collabEffect: {
    name: '堕ちた天使',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 50 });
    },
  },
  arts: {
    '♰漆黒の翼♰': {
      *onDownDealt(ctx) {
        const downed = ctx.downedInfo?.holomem;
        if (!downed || downed.damage - ctx.engine.effectiveHp(downed) < 50) return;
        ctx.reduceOpponentLife(1);
        ctx.log('「♰漆黒の翼♰」: 残りHPを50以上オーバーしてダウンさせた → 相手のライフ-1');
      },
    },
  },
};
