/** 七詩ムメイ (hBP01-002) 推しホロメン・白 */
export default {
  number: 'hBP01-002',
  ai: { roleTags: ['search', 'wall'], synergyWith: { tags: ['Promise'] } },
  onDamageOshiSkill: {
    cost: 2,
    title: '推しスキル「文明の守護者」: 受けるダメージ-50しますか？',
    canUse(engine, defIdx, target) {
      return engine.state.turnPlayer !== defIdx && (target.stack[0].tags || []).includes('Promise');
    },
    reduce() { return 50; },
  },
  spOshiSkill: {
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    ai: { value: ({ player }) => (player.deck.length > 0 ? 22 : -10) },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'イベント' },
        title: '手札に加えるイベントを選択',
      });
    },
  },
};
