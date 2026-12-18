/** 一条莉々華 (hBP06-047) 赤・2nd */
export default {
  number: 'hBP06-047',
  ai: { roleTags: ['draw', 'removal'], synergyWith: { names: ['一条莉々華', '限界飯'] } },
  collabEffect: {
    name: '家にあるもの限界飯',
    *run(ctx) {
      if (ctx.nameIs(ctx.player.oshi, '一条莉々華') && ctx.countCards('archive', { name: '限界飯' }) >= 2) {
        ctx.draw(2);
      }
    },
  },
  arts: {
    'ガチでなんもない。タスケテ。': {
      *run(ctx) {
        if (!ctx.inSourceZone('collab')) return;
        const zone = ctx.opponent.collab ? 'collab' : 'center';
        yield* ctx.dealSpecialDamageTo({ target: { zone }, side: 'opp', amount: 50, select: 'unique' });
      },
    },
  },
};
