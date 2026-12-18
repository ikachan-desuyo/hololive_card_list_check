/** ワトソン・アメリア (hBP01-101) 無色・Spot */
export default {
  number: 'hBP01-101',
  ai: { roleTags: ['recycle'] },
  collabEffect: {
    name: '手がかり発見',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { supportType: 'アイテム' },
        optional: true,
        title: 'アーカイブのアイテム1枚を手札に戻す（任意）',
      });
    },
  },
};
