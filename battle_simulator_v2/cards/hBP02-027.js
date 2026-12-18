/** 大神ミオ (hBP02-027) 緑・1st・Buzz */
export default {
  number: 'hBP02-027',
  ai: {
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].deck.length >= 4 ? 12 : -10),
  },
  arts: {
    'タロットの導き': {
      *run(ctx) {
        if (ctx.player.deck.length === 0) return;
        const ok = yield ctx.confirm('デッキの上から1枚をアーカイブしてこのアーツを強化しますか？');
        if (!ok) return;
        const { matched } = yield* ctx.revealTopDeckAndProcess({
          count: 1,
          useRevealBonus: false,
          match: () => true,
          dest: 'archive',
          rest: 'archive',
        });
        const top = matched[0];
        if (!top) return;
        if (top.kind === 'holomen') ctx.addArtBonus(20, 'アーカイブしたカードがホロメン');
        else if (top.kind === 'support') ctx.addArtBonus(50, 'アーカイブしたカードがサポートカード');
      },
    },
  },
};
