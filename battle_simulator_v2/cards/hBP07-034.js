/**
 * 輪堂千速 (hBP07-034) 緑・1st・HP190
 * ブルームエフェクト「ぶいぶい走らせるぞ！！！」: 自ステージエール1枚アーカイブ可→#FLOW#GLOW Debut/1st/Spot 1枚サーチ
 * アーツ「どっちが速いｶﾅ？！？！？！」(20+): 〈ふぐ太郎〉装着なら+10
 */
export default {
  number: 'hBP07-034',
  ai: { bloomValue: ({ engine, player }) => (player.deck.length > 0 && engine._stageHolomems(player).some((h) => h.cheers.length > 0) ? 50 : 0) },
  bloomEffect: {
    name: 'ぶいぶい走らせるぞ！！！',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'stageCheer', count: 1, optional: true,
        title: '自分のステージのエール1枚をアーカイブして効果を使いますか？',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', allTags: ['FLOW', 'GLOW'], level: ['Debut', '1st', 'Spot'] },
        title: '手札に加える #FLOW #GLOW ホロメンを選択（Debut/1st/Spot・任意）',
      });
    },
  },
  arts: {
    'どっちが速いｶﾅ？！？！？！': {
      dmgBonus: (ctx) => (ctx.hasAttachment(ctx.sourceHolomem, { name: 'ふぐ太郎' }) ? 10 : 0),
    },
  },
};
