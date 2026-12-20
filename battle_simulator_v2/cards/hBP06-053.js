/** ムーナ・ホシノヴァ (hBP06-053) 青・2nd */
export default {
  number: 'hBP06-053',
  ai: { roleTags: ['removal', 'finisher'] },
  collabEffect: {
    name: '星の運命',
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'opp',
        filter: { zone: ['center', 'collab'] },
        title: '特殊ダメージを与える相手ホロメンを選択（センターかコラボ）',
        intent: 'specialDamage',
        specialAmount: (e) => e.holomem.damage || 0,
        noLifeOnDown: false,
        sourceHolomem: ctx.sourceHolomem,
        sourceCard: ctx.sourceCard,
      });
      if (target && target.holomem.damage > 0) yield* ctx.dealSpecialDamage(target, target.holomem.damage);
    },
  },
  arts: {
    'Tidal Eclipse': {
      *run(ctx) {
        if ((ctx.sourceHolomem?.cheers.length || 0) < 4) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 90,
          title: '特殊ダメージ90を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
