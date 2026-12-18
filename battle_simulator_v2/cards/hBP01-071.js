/** 尾丸ポルカ (hBP01-071) 赤・1st・Buzz */
export default {
  number: 'hBP01-071',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['座員'] } },
  bloomEffect: {
    name: 'ポルカイリュージョン',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { name: '座員' },
        optional: true,
        title: 'アーカイブの〈座員〉1枚を手札に戻す',
      });
    },
  },
  arts: {
    'ポルカサーカス': {
      dmgBonus(ctx) {
        return ctx.holomems('self').reduce(
          (fans, e) => fans + e.holomem.attachments.filter((a) => a.supportType === 'ファン').length,
          0,
        ) * 20;
      },
    },
  },
};
