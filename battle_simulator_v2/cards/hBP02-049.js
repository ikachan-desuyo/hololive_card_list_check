/** クレイジー・オリー (hBP02-049) 紫・Debut */
export default {
  number: 'hBP02-049',
  ai: { roleTags: ['draw'] },
  collabEffect: {
    name: 'オリーがいつも見てるよ',
    *run(ctx) {
      ctx.draw(1);
      if (ctx.player.hand.length > 0) {
        yield* ctx.payCost({ type: 'hand', count: 1, title: 'アーカイブする手札を選択' });
      }
    },
  },
};
