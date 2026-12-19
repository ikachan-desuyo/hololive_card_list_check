/**
 * フワワ・アビスガード (hBP08-056) 青・1st・HP160
 * コラボエフェクト「ドキドキDoggy -Fuwawa-」: デッキから1st〈モココ・アビスガード〉1枚サーチ
 */
export default {
  number: 'hBP08-056',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 60 : 0) },
  collabEffect: {
    name: 'ドキドキDoggy -Fuwawa-',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '1st', name: 'モココ・アビスガード' },
        title: '手札に加える1stホロメンの〈モココ・アビスガード〉を選択',
      });
    },
  },
};
