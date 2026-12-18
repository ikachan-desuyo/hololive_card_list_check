/**
 * アーカイブパソコン (hBP07-092) サポート・アイテム・LIMITED
 * アーカイブのホロメン1〜3枚をデッキに戻してシャッフル→2ドロー (Q606/Q607)
 */
export default {
  number: 'hBP07-092',
  ai: { supportValue: () => 28 },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0 || ctx.hasCards('archive', { kind: 'holomen' }),
    *run(ctx) {
      const ret = yield* ctx.returnCardsToDeck({
        from: 'archive', match: { kind: 'holomen' }, min: 1, max: 3, dest: 'shuffle', order: false,
        title: 'デッキに戻すアーカイブのホロメンを選択（1～3枚）',
      });
      if (ret.length === 0) ctx.shuffleDeck();
      ctx.draw(2);
    },
  },
};
