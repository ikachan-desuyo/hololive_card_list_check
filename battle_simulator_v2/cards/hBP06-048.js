/** ムーナ・ホシノヴァ (hBP06-048) 青・Debut */
export default {
  number: 'hBP06-048',
  ai: { roleTags: ['removal'] },
  arts: {
    'ムーンペース': {
      *run(ctx) {
        const h = ctx.sourceHolomem;
        const hasNonBlue = (h?.cheers || []).some((c) => [...ctx.cheerEffectiveColors(h, c)].some((col) => col !== '青'));
        if (!hasNonBlue) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          side: 'opp',
          amount: 10,
          noLifeOnDown: true,
          title: '特殊ダメージ10を与える相手のバックホロメンを選択',
        });
      },
    },
  },
};
