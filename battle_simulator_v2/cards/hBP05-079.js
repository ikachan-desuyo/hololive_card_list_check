/** み俺恥 (hBP05-079) サポート・イベント・LIMITED */
export default {
  number: 'hBP05-079',
  ai: { roleTags: ['draw', 'ramp'] },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0
      || ((ctx.player.downedCardsLastOppTurn || []).length > 0
        && ctx.player.life.length < ctx.opponent.life.length
        && ctx.hasCards('archive', { kind: 'cheer' })),
    *run(ctx) {
      ctx.draw(2);
      if ((ctx.player.downedCardsLastOppTurn || []).length === 0) return;
      if (ctx.player.life.length >= ctx.opponent.life.length) return;
      yield* ctx.sendCheerFromArchive({
        count: 1,
        optional: false,
        title: '自分のホロメンに送るエールをアーカイブから選択',
      });
    },
  },
};
