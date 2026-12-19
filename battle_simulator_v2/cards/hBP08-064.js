/**
 * 鷹嶺ルイ (hBP08-064) 紫・1st・HP170
 * コラボエフェクト「荒事上等」: 手札1枚アーカイブ可→相手センター/コラボに特殊30
 * アーツ「眠らない街の仕事屋」(20): デッキから〈ルイ友〉1枚を自ホロメンに付ける
 */
export default {
  number: 'hBP08-064',
  ai: { collabValue: ({ engine, player }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return player.hand.length >= 1 && (opp?.center || opp?.collab) ? 50 : 0; } },
  collabEffect: {
    name: '荒事上等',
    *run(ctx) {
      if (ctx.findHolomems('opp', { zone: ['center', 'collab'] }).length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'hand', count: 1, optional: true,
        title: '手札1枚をアーカイブして相手のセンター/コラボに特殊ダメージ30を与える？',
      });
      if (!paid.paid) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] }, amount: 30,
        title: '特殊ダメージ30を与える相手のセンター/コラボホロメンを選択',
      });
    },
  },
  arts: {
    '眠らない街の仕事屋': {
      *run(ctx) {
        yield* ctx.searchDeckToAttach({
          match: { name: 'ルイ友' }, target: {}, count: 1,
          title: '付ける〈ルイ友〉を選択（任意）',
        });
      },
    },
  },
};
