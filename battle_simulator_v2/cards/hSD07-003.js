/** 不知火フレア (hSD07-003) 黄・Debut・HP50（2025-03-10 エラッタ / Q751 準拠） */
const TARGET_NAMES = ['尾丸ポルカ', 'さくらみこ', '星街すいせい', '白銀ノエル'];

export default {
  number: 'hSD07-003',
  ai: { collabValue: ({ engine, player }) => (engine._stageCount(player) <= 5 && player.deck.length > 0 ? 30 : 0) },
  collabEffect: {
    name: '大切な仲間たちと',
    *run(ctx) {
      if (ctx.engine._stageCount(ctx.player) > 5) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', level: 'Debut', name: TARGET_NAMES },
        count: 1, maxStageCount: 6, triggerEnter: true,
        title: 'ステージに出すDebutホロメンを選択',
      });
    },
  },
};
