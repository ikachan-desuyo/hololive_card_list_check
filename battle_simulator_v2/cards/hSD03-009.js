/** 猫又おかゆ (hSD03-009) 青・2nd・HP190 */
export default {
  number: 'hSD03-009',
  ai: { roleTags: ['removal'] },
  arts: {
    'おかゆ～': {
      *run(ctx) {
        const blueCheers = ctx.sourceHolomem.cheers.filter((c) => ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('青'));
        if (blueCheers.length < 2) return;
        const ok = yield ctx.confirm('青エール2枚をアーカイブして特殊ダメージ30を与えますか？', '発動する', '発動しない', {
          intent: 'optionalCheerCost',
          cheerCostType: 'selfCheer',
          cheerCostCount: 2,
          sourceHolomem: ctx.sourceHolomem,
          bonusSpecialDamage: 30,
        });
        if (!ok) return;
        const picked = yield ctx.chooseCards({ cards: blueCheers, count: 2, title: 'コスト: アーカイブする青エールを選択（2枚）', intent: 'discard' });
        if (picked.length < 2) return;
        for (const cheer of picked) yield* ctx.archiveCheer(ctx.sourceHolomem, cheer);
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 30 });
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, amount: 30, title: '特殊ダメージ30を与える相手バックホロメンを選択' });
      },
    },
  },
};
