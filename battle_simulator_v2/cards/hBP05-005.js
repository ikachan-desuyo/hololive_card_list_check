/** 癒月ちょこ (hBP05-005) 推しホロメン */
const FOOD_EVENT = { supportType: 'イベント', tag: '食べ物' };
const isFoodEvent = (c) => c.kind === 'support' && c.supportType === 'イベント' && (c.tags || []).includes('食べ物');

export default {
  number: 'hBP05-005',
  ai: { roleTags: ['search', 'recycle', 'finisher'], synergyWith: { tags: ['食べ物', '料理'] } },
  oshiSkill: {
    name: 'ちょこまみれになっちゃえっ！',
    aiSkip: (engine, ownerIdx) => !engine.state.players[ownerIdx].deck.some(isFoodEvent),
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: FOOD_EVENT,
        count: 1,
        title: '手札に加える#食べ物イベントをデッキから選択',
      });
    },
  },
  spOshiSkill: {
    name: 'ちょこっとクッキング',
    aiSkip: (engine, ownerIdx) => !engine.state.players[ownerIdx].archive.some(isFoodEvent),
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: FOOD_EVENT,
        min: 1,
        max: 4,
        title: '手札に戻す#食べ物イベントをアーカイブから選択（1～4枚）',
      });
      yield* ctx.addTurnBuff({
        target: { tag: '料理' },
        select: 'all',
        kind: 'artsPlus',
        amount: 40,
        description: 'このターンの間、自分のステージの#料理ホロメン全員のアーツ+40',
      });
    },
  },
};
