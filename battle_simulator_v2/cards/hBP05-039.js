/** 一条莉々華 (hBP05-039) 赤・1st・Buzz */
export default {
  number: 'hBP05-039',
  ai: { roleTags: ['removal', 'finisher'], synergyWith: { names: ['限界飯'] } },
  arts: {
    '人生に手遅れとかないから': {
      *run(ctx) {
        if (!ctx.usedSupportNamed('限界飯')) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, side: 'opp', amount: 20, select: 'all' });
      },
    },
    'いつでも軌道修正できる': {
      dmgBonus(ctx) {
        const t = ctx.artTarget;
        if (!t || ctx.opponent.collab !== t) return 0;
        return (ctx.isBloomLevel(t, '1st') || ctx.isBloomLevel(t, '2nd')) ? 70 : 0;
      },
    },
  },
};
