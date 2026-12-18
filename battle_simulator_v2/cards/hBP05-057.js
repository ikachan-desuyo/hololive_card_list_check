/** ネリッサ・レイヴンクロフト (hBP05-057) 紫・Debut */
export default {
  number: 'hBP05-057',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['歌'] } },
  collabEffect: {
    name: 'Going out!',
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { tag: '歌' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 10,
        title: 'アーツ+10する #歌 を持つホロメンを選択',
      });
    },
  },
};
