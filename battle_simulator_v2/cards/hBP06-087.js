/** しめじダンス (hBP06-087) サポート・イベント */
export default {
  number: 'hBP06-087',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['儒烏風亭らでん'] } },
  support: {
    canUse: (ctx) => ctx.nameIs(ctx.player.oshi, '儒烏風亭らでん')
      && (ctx.player.cheerDeck.length > 0 || ctx.hasCards('archive', { kind: 'holomen', name: '儒烏風亭らでん' })),
    *run(ctx) {
      ctx.archiveCheerDeckTop(1);
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', name: '儒烏風亭らでん' },
        count: 1,
        title: '手札に戻す〈儒烏風亭らでん〉を選択',
      });
    },
  },
};
