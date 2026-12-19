/**
 * ベスティア・ゼータ (hBP07-019) 白・1st・HP230・Buzz
 * ブルームエフェクト「準備万端！」: デッキから[〈BAZO〉/〈Zecretary〉]1枚を自〈ベスティア・ゼータ〉に付ける
 * アーツ「ホロライブID初代ダンスクイーン」(50): マスコット/ファン装着なら1ドロー
 */
export default {
  number: 'hBP07-019',
  ai: { bloomValue: ({ player }) => (player.deck.length > 0 ? 60 : 0) },
  bloomEffect: {
    name: '準備万端！',
    *run(ctx) {
      yield* ctx.searchDeckToAttach({
        match: { kind: 'support', name: ['BAZO', 'Zecretary'] },
        target: { name: 'ベスティア・ゼータ' },
        count: 1,
        title: '〈ベスティア・ゼータ〉に付ける[〈BAZO〉か〈Zecretary〉]を選択',
      });
    },
  },
  arts: {
    'ホロライブID初代ダンスクイーン': {
      *run(ctx) {
        if (ctx.hasAttachment(ctx.sourceHolomem, { supportType: ['マスコット', 'ファン'] })) {
          ctx.draw(1);
        }
      },
    },
  },
};
