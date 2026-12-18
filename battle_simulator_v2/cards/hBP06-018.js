/** 響咲リオナ (hBP06-018) 白・1st */
export default {
  number: 'hBP06-018',
  ai: { roleTags: ['finisher'], synergyWith: { tags: ['FLOW', 'GLOW'] } },
  collabEffect: {
    name: 'FLOW GLOWのリーダー',
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { allTags: ['FLOW', 'GLOW'] },
        select: 'choose',
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20する #FLOW GLOW ホロメンを選択',
      });
    },
  },
  arts: {
    'Brr! Brr!': {
      *run(ctx) {
        yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
      },
    },
  },
};
