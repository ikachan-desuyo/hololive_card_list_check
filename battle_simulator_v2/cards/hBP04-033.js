/** 一条莉々華 (hBP04-033) 赤・Debut */
export default {
  number: 'hBP04-033',
  ai: { roleTags: ['removal'], synergyWith: { names: ['限界飯'] } },
  arts: {
    'リミットオーバー': {
      *run(ctx) {
        if (!ctx.usedSupportNamed('限界飯')) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, side: 'opp', amount: 20, select: 'all' });
      },
    },
  },
};
