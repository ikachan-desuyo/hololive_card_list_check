/** ReGLOSS (hPR-002) サポート・イベント・LIMITED */
export default {
  number: 'hPR-002',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue: ({ engine, player }) =>
      engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('ReGLOSS')) ? 26 : 14,
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0 && ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 0, max: 4, upTo: true,
        match: { kind: 'holomen', tag: 'ReGLOSS' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える #ReGLOSS ホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
