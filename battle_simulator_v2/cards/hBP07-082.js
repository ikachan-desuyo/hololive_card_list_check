/**
 * 桃鈴ねね (hBP07-082) 黄・2nd・HP200
 * コラボエフェクト「ねぽらぼが最強です！！！！！！！！！！！！！」: デッキから#5期生 2ndホロメン1枚サーチ
 */
export default {
  number: 'hBP07-082',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 60 : 0) },
  collabEffect: {
    name: 'ねぽらぼが最強です！！！！！！！！！！！！！',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '2nd', tag: '5期生' },
        title: '手札に加える #5期生 の2ndホロメンを選択',
      });
    },
  },
};
