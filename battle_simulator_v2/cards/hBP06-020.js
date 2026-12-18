/** 響咲リオナ (hBP06-020) 白・2nd */
export default {
  number: 'hBP06-020',
  ai: { roleTags: ['draw', 'finisher'], synergyWith: { tags: ['FLOW', 'GLOW'] } },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx || ctx.player.deck.length === 0) return;
      if (!(yield ctx.confirm('デッキの上から2枚をアーカイブしますか？'))) return;
      yield* ctx.revealTopDeckAndProcess({ count: 2, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
      const names = new Set(ctx.findHolomems('self', { allTags: ['FLOW', 'GLOW'] }).map((e) => e.top.name));
      if (names.size > 0) ctx.draw(names.size);
    },
  },
  arts: {
    'レゾナンスロア': {
      *run(ctx) {
        const max = Math.min(3, ctx.player.deck.length);
        if (max === 0) return;
        const count = yield {
          kind: 'choose',
          player: ctx.playerIdx,
          title: 'デッキの上から何枚アーカイブしますか？',
          buildOptions: () => Array.from({ length: max }, (_, i) => ({ id: `n_${i + 1}`, label: `${i + 1}枚`, value: i + 1 })),
        };
        if (!count) return;
        const { revealed } = yield* ctx.revealTopDeckAndProcess({ count, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
        if (revealed.length > 0) ctx.addArtBonus(revealed.length * 20, `アーカイブ${revealed.length}枚`);
      },
    },
  },
};
