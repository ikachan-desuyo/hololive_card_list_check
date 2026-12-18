/** 夏色まつり (hBP06-076) 黄・1st・Buzz */
export default {
  number: 'hBP06-076',
  ai: { roleTags: ['search', 'finisher'], synergyWith: { names: ['えびふらいおん', 'まつりす'] } },
  arts: {
    'まつりちゃんにメロメロになれよ❤︎': {
      dmgBonus(ctx) {
        const t = ctx.artTarget;
        if (!t || !ctx.isBloomLevel(t, '2nd')) return 0;
        return ctx.countSupportThisTurn((c) => c.limited && c.supportType === 'イベント') > 0 ? 70 : 0;
      },
    },
  },
  bloomEffect: {
    name: 'レッツパフォーミング',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { name: ['えびふらいおん', 'まつりす'] },
        count: 1,
        title: '手札に加える〈えびふらいおん〉か〈まつりす〉を選択',
      });
    },
  },
};
