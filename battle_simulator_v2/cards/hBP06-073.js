/** 夏色まつり (hBP06-073) 黄・Debut */
export default {
  number: 'hBP06-073',
  ai: { roleTags: ['search'], synergyWith: { names: ['夏色まつり'] } },
  collabEffect: {
    name: 'いっしょに居てくれる…？',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond() && !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, '夏色まつり'),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond() || !ctx.nameIs(ctx.player.oshi, '夏色まつり')) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'support', limited: true },
        count: 1,
        title: '手札に加えるLIMITEDのサポートカードを選択（任意）',
      });
    },
  },
};
