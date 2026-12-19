/** GEOW (hSD12-016) サポート・マスコット */
export default {
  number: 'hSD12-016',
  ai: { confirmValue: () => 8 },
  attached: { hpPlus: () => 20 },
  triggers: {
    *onAttach(ctx) {
      if (ctx.fromZone !== 'hand') return;
      const h = ctx.sourceHolomem;
      if (!h || !ctx.nameIs(h.stack[0], '古石ビジュー')) return;
      if (!ctx.isBloomLevel(h, '1st') && !ctx.isBloomLevel(h, '2nd')) return;
      if (ctx.player.cheerDeck.length === 0) return;
      const paid = yield* ctx.payCost({ type: 'stageCheer', count: 1, optional: true, title: 'ステージのエール1枚をアーカイブして、エールデッキから1枚を送りますか？' });
      if (!paid.paid) return;
      yield* ctx.searchCheerDeckAndSend({ count: 1, optional: false, title: 'エールデッキから送るエールを選択' });
    },
  },
};
