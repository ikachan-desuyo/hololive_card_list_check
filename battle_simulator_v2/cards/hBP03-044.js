/** 星街すいせい (hBP03-044) 青・1st */
export default {
  number: 'hBP03-044',
  ai: { roleTags: ['search'], synergyWith: { names: ['星街すいせい'] } },
  bloomEffect: {
    name: 'プラネットステージ',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        pick: 1,
        upTo: true,
        match: { name: '星街すいせい' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える〈星街すいせい〉を選択（任意）',
      });
    },
  },
  arts: {
    'バーチャルゴースト': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '星街すいせい')) return;
        yield* ctx.moveCheers({
          from: { self: true },
          to: { zone: 'back', name: '星街すいせい' },
          match: (c) => ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('青'),
          count: 1,
          optional: true,
          title: 'バックの〈星街すいせい〉に付け替える青エールを選択（任意）',
        });
      },
    },
  },
};
