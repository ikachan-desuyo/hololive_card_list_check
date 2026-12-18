/** ムーナ・ホシノヴァ (hBP04-049) 青・2nd */
export default {
  number: 'hBP04-049',
  ai: { roleTags: ['removal', 'finisher'] },
  arts: {
    'Shining Moon': {
      dmgBonus: (ctx) => ctx.findHolomems('self', { diffColorFrom: ctx.sourceHolomem }).length > 0 ? 50 : 0,
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          side: 'opp',
          amount: 20,
          title: '特殊ダメージ20を与える相手のバックホロメンを選択',
        });
      },
    },
  },
};
