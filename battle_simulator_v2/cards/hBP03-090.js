/** ホロライブ言えるかな？ (hBP03-090) サポート・イベント */
export default {
  number: 'hBP03-090',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue({ engine, player }) {
      const hits = player.deck.filter((c) => c.kind === 'holomen' && engine._hasBloomLevel(c, 'Debut')).length;
      return hits > 0 ? Math.min(22, 8 + hits) : 2;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', level: 'Debut' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える Debut ホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
