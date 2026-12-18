/** アキ・ローゼンタール (hBP01-003) 推しホロメン・緑 */
export default {
  number: 'hBP01-003',
  ai: { roleTags: ['search'], synergyWith: { names: ['石の斧'] } },
  oshiSkill: {
    name: 'サバイバルパワー',
    aiSkip(engine, ownerIdx) {
      return !engine.state.players[ownerIdx].deck.some((c) => engine._nameIs(c, '石の斧'));
    },
    *run(ctx) {
      yield* ctx.searchDeckToAttach({
        match: { name: '石の斧' },
        target: { color: '緑' },
        title: 'デッキから〈石の斧〉1枚を公開して自分の緑ホロメンに付ける',
      });
    },
  },
  spOshiSkill: {
    name: '大地の唄',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !p.center || !engine._hasColor(p.center, '緑') || p.center.damage <= 0;
    },
    *run(ctx) {
      const center = ctx.player.center;
      if (center && ctx.engine._hasColor(center, '緑')) ctx.healAll(center);
    },
  },
};
