/** ハコス・ベールズ (hBP06-042) 赤・1st */
export default {
  number: 'hBP06-042',
  ai: { roleTags: ['draw', 'finisher'] },
  bloomEffect: {
    name: 'Strawberry Princess',
    *run(ctx) {
      if (ctx.player.hand.length > 0) yield* ctx.payCost({ type: 'hand', count: 1, title: 'アーカイブする手札を選択' });
      ctx.draw(1);
    },
  },
  arts: {
    'イチゴで彩る誕生日': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 2,
          optional: true,
          title: '手札2枚をアーカイブしてこのアーツ+20しますか？',
        });
        if (paid.paid) ctx.addArtBonus(20, '手札2枚をアーカイブ');
      },
    },
  },
};
