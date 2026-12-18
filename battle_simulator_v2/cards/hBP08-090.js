/**
 * エレガントパソコン (hBP08-090) サポート・アイテム・LIMITED
 * アーカイブの[マスコット/ファン]合計1〜3枚をデッキに戻してシャッフル→2ドロー
 */
export default {
  number: 'hBP08-090',
  ai: { supportValue: () => 28 },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0 || ctx.hasCards('archive', { supportType: ['マスコット', 'ファン'] }),
    *run(ctx) {
      const ret = yield* ctx.returnCardsToDeck({
        from: 'archive', match: { supportType: ['マスコット', 'ファン'] },
        min: 1, max: 3, dest: 'shuffle', order: false,
        title: 'デッキに戻すマスコット/ファンを選択（1～3枚）',
      });
      if (ret.length === 0) ctx.shuffleDeck();
      ctx.draw(2);
    },
  },
};
