/** 儒烏風亭らでん (hBP04-021) 緑・Debut */
export default {
  number: 'hBP04-021',
  ai: { roleTags: ['wall'], synergyWith: { tags: ['ReGLOSS', 'きのこ'] } },
  collabEffect: {
    name: 'あなたに学びと面白いをお届け',
    *run(ctx) {
      if (ctx.countSupportThisTurn((c) => c.supportType === 'イベント' && ctx.hasTag(c, 'きのこ')) === 0) return;
      yield* ctx.healHolomems({
        target: { tag: 'ReGLOSS' },
        amount: 20,
        count: 1,
        title: 'HPを20回復する #ReGLOSS のホロメンを選択',
      });
    },
  },
};
