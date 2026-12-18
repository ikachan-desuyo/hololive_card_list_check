/** ホロライブゲーマーズ (hBP02-082) サポート・イベント・LIMITED */
export default {
  number: 'hBP02-082',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { tags: ['ゲーマーズ'] },
    supportValue({ player }) {
      if (player.hand.length - 1 > 6) return 0;
      const hits = player.deck.filter((c) => c.kind === 'holomen' && (c.tags || []).includes('ゲーマーズ')).length;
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
        match: { kind: 'holomen', tag: 'ゲーマーズ' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #ゲーマーズ のホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
