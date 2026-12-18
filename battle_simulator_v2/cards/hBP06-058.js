/** 森カリオペ (hBP06-058) 青・1st */
export default {
  number: 'hBP06-058',
  ai: { roleTags: ['draw'] },
  collabEffect: {
    name: 'Yes, Chef.',
    *run(ctx) {
      ctx.draw(3);
      yield* ctx.payCost({ type: 'hand', count: Math.min(2, ctx.player.hand.length), title: 'アーカイブする手札を選択（2枚）' });
    },
  },
  arts: {
    'a chef’s journey’s end.': {
      *run(ctx) {
        const h = ctx.sourceHolomem;
        if (!(h?.cheers || []).some((c) => ctx.cheerEffectiveColors(h, c).has('紫'))) return;
        ctx.draw(1);
        yield* ctx.revealTopDeckAndProcess({ count: 2, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
      },
    },
  },
};
