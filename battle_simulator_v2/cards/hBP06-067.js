/** 戌神ころね (hBP06-067) 紫・Debut */
export default {
  number: 'hBP06-067',
  ai: { roleTags: ['draw'], synergyWith: { tags: ['ゲーマーズ'] } },
  collabEffect: {
    name: 'ホロライブの狂犬',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand',
        match: { kind: 'holomen', tag: 'ゲーマーズ' },
        count: 1,
        optional: true,
        title: '手札の#ゲーマーズホロメン1枚をアーカイブしてデッキを1枚引きますか？',
      });
      if (paid.paid) ctx.draw(1);
    },
  },
};
