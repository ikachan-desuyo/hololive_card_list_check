/** 限界飯 (hBP04-091) サポート・イベント */
export default {
  number: 'hBP04-091',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['一条莉々華'] } },
  support: {
    canUse: (ctx) => !ctx.oncePerTurnUsed('hBP04-091:限界飯')
      && ctx.findHolomems('self', { name: '一条莉々華' }).length > 0,
    *run(ctx) {
      const targets = yield* ctx.addTurnBuff({
        target: { name: '一条莉々華' },
        select: 'choose',
        kind: 'artCostReduce',
        amount: 1,
        extra: { color: '無色' },
        title: 'アーツの必要無色エール-1にする〈一条莉々華〉を選択',
      });
      if (targets.length > 0) ctx.markOncePerTurn('hBP04-091:限界飯');
    },
  },
};
