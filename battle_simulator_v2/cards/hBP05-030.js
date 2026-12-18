/** 尾丸ポルカ (hBP05-030) 赤・Debut */
export default {
  number: 'hBP05-030',
  ai: { roleTags: ['finisher'] },
  collabEffect: {
    name: 'まばゆい日常を君と',
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { zone: 'center', hasAttachment: { supportType: 'ファン' } },
        select: 'all',
        kind: 'artsPlus',
        amount: 10,
        description: 'このターン、ファン付きセンターのアーツ+10',
      });
    },
  },
};
