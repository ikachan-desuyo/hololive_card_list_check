/** 尾丸ポルカ (hBP01-070) 赤・1st */
export default {
  number: 'hBP01-070',
  ai: { roleTags: ['search'], synergyWith: { names: ['座員'] } },
  bloomEffect: {
    name: '宴の始まりだ！',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'ファン' },
        title: 'デッキからファン1枚を公開して手札に加える',
      });
    },
  },
  arts: {
    '共依存': {
      canUse(ctx) {
        return ctx.hasAttachment(ctx.sourceHolomem, { name: '座員' });
      },
    },
  },
};
