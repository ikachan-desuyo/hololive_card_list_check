/** 角巻わため (hBP03-007) 推しホロメン・黄 */
export default {
  number: 'hBP03-007',
  ai: { roleTags: ['search', 'ramp'], synergyWith: { names: ['角巻わため'] } },
  oshiSkill: {
    name: 'Member sheep いらっしゃい！',
    aiSkip(engine, ownerIdx) {
      return !engine.state.players[ownerIdx].deck.some((c) => c.kind === 'support' && c.supportType === 'ファン');
    },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'ファン' },
        title: 'デッキからファン1枚を公開して手札に加える',
      });
    },
  },
  spOshiSkill: {
    name: 'わためは悪くないよねぇ？',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return p.cheerDeck.length === 0 || !engine._stageHolomems(p).some((h) => engine._nameIs(h.stack[0], '角巻わため'));
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.nameIs(e.top, '角巻わため'),
        title: 'エールデッキの上から2枚を送る〈角巻わため〉を選択',
      });
      if (!entry) return;
      ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 2 });
    },
  },
};
