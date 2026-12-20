/**
 * 雪花ラミィ (hBP09-082) ホロメン・黄・2nd (HP: 200)
 * ブルームエフェクト「トレーニング完了」:
 *   自分のアーカイブに#ラミィのお酒を持つサポートがあるなら、
 *   自分のエールデッキの上から1枚を自分の〈雪花ラミィ〉に送る。
 */
export default {
  number: 'hBP09-082',

  bloomEffect: {
    name: 'トレーニング完了',
    *run(ctx) {
      if (!ctx.hasCards('archive', { kind: 'support', tag: 'ラミィのお酒' })) return;
      if (ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '雪花ラミィ' },
        title: 'エールを送る〈雪花ラミィ〉を選択',
      });
      if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒', '5期生'] },
    bloomValue: ({ engine, player }) => (player.cheerDeck.length > 0 && player.archive.some((c) => c.kind === 'support' && (c.tags || []).includes('ラミィのお酒')) && engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '雪花ラミィ')) ? 42 : 0),
  },
};
