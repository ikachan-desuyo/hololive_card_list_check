/** ホロライブ インドネシア2期生 (hBP02-081) サポート・イベント・LIMITED */
export default {
  number: 'hBP02-081',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { tags: ['ID2期生'] },
    supportValue({ player }) {
      if (player.hand.length - 1 > 6) return 0;
      const hits = player.deck.filter((c) => c.kind === 'holomen' && (c.tags || []).includes('ID2期生')).length;
      return hits > 0 ? Math.min(28, 12 + hits) : 4;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: 'ID2期生' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #ID2期生 のホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
