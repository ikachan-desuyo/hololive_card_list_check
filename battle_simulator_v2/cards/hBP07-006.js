/**
 * AZKi (hBP07-006) 推しホロメン・紫
 * 推しステージスキル「ETERNiTY FRONTiER」: ホロパワー1枚につきセンター〈AZKi〉のアーツ+20
 * 推しスキル「行くよ、開拓者。」[-1][T1]: 直前の相手ターンにダウンありならデッキからイベント1枚サーチ
 */
export default {
  number: 'hBP07-006',
  oshiStageSkill: {
    name: 'ETERNiTY FRONTiER',
    artsPlus(holomem, engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      if (p.center !== holomem || !engine._nameIs(holomem.stack[0], 'AZKi')) return 0;
      return (p.holoPower.length || 0) * 20;
    },
  },
  oshiSkill: {
    name: '行くよ、開拓者。',
    aiSkip: (engine, idx) => {
      const p = engine.state.players[idx];
      return p.deck.length === 0 || (p.downedCardsLastOppTurn || []).length === 0;
    },
    ai: { value: 45 },
    *run(ctx) {
      if ((ctx.player.downedCardsLastOppTurn || []).length === 0) return;
      yield* ctx.searchDeckToHand({
        match: { supportType: 'イベント' },
        count: 1,
        title: '手札に加えるイベントを選択（任意）',
      });
    },
  },
};
