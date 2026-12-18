/** クレイジー・オリー (hBP02-051) 紫・1st */
export default {
  number: 'hBP02-051',
  ai: { roleTags: ['comboPiece', 'recycle'], synergyWith: { tags: ['ID2期生'] } },
  bloomEffect: {
    name: '限界化！！',
    *run(ctx) {
      const key = 'hBP02-051:限界化';
      if (ctx.oncePerTurnUsed(key)) return;
      const done = yield* ctx.bloomFromArchiveFlow({
        targetFilter: (e) => ctx.isBloomLevel(e.holomem, 'Debut') && ctx.hasTag(e.top, 'ID2期生'),
        optional: true,
      });
      if (done) ctx.markOncePerTurn(key);
    },
  },
};
