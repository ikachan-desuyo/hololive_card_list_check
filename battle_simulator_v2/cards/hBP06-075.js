/** 夏色まつり (hBP06-075) 黄・1st */
const COUNT_TYPES = ['マスコット', 'ファン'];

export default {
  number: 'hBP06-075',
  ai: { roleTags: ['finisher'] },
  arts: {
    'ダンスレッスン頑張るぞ！': {
      *run(ctx) {
        const count = ctx.holomems('self').reduce(
          (s, e) => s + e.holomem.attachments.filter((a) => COUNT_TYPES.includes(a.supportType)).length, 0,
        );
        const rolls = Math.min(count, 4);
        if (rolls === 0) return;
        const values = yield* ctx.rollDiceFlow({ count: rolls });
        const hits = values.filter((v) => v >= 4).length;
        if (hits > 0) ctx.addArtBonus(hits * 10, `4以上${hits}回`);
      },
    },
  },
};
