/** 百鬼あやめ (hBP06-034) 赤・Debut */
export default {
  number: 'hBP06-034',
  ai: { roleTags: ['finisher'], synergyWith: { names: ['百鬼あやめ'] } },
  arts: {
    '夏の海でドキドキデート': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 1,
          optional: true,
          title: '手札1枚をアーカイブして、センターの〈百鬼あやめ〉のアーツ+30しますか？',
        });
        if (!paid.paid) return;
        yield* ctx.addTurnBuff({
          target: { zone: 'center', name: '百鬼あやめ' },
          select: 'all',
          kind: 'artsPlus',
          amount: 30,
          description: 'このターン、自分のセンターの〈百鬼あやめ〉のアーツ+30',
        });
      },
    },
  },
};
