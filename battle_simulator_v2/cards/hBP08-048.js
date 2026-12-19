/**
 * 水宮枢 (hBP08-048) 青・Debut・HP110
 * コラボエフェクト「けはいあり183cm」: 自エール1枚アーカイブ可→デッキから〈けはい〉1枚サーチ
 */
export default {
  number: 'hBP08-048',
  ai: { collabValue: ({ engine, player }) => (player.deck.length > 0 && engine._stageHolomems(player).some((h) => h.cheers.length > 0) ? 50 : 0) },
  collabEffect: {
    name: 'けはいあり183cm',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'stageCheer', count: 1, optional: true,
        title: '自分のステージのエール1枚をアーカイブして、デッキから〈けはい〉1枚を手札に加えますか？',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { name: 'けはい' },
        title: '手札に加える〈けはい〉を選択',
      });
    },
  },
};
