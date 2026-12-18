/** レトロパソコン (hBP02-077) サポート・アイテム・LIMITED */
export default {
  number: 'hBP02-077',
  ai: {
    roleTags: ['recycle'],
    supportValue({ player }) {
      if (player.life.length > 3) return 0;
      return player.archive.some((c) => c.kind === 'holomen') ? 12 : 0;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.life.length <= 3 && ctx.hasCards('archive', { kind: 'holomen' }); },
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen' },
        title: 'アーカイブのホロメン1枚を手札に戻す',
      });
    },
  },
};
