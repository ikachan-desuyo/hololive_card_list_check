/**
 * ラプラス・ダークネス (hBP07-071) 紫・Debut・HP120
 * コラボエフェクト「おい、お前」: デッキ上5枚→Debut紫ホロメン1枚手札・残り下戻し
 */
export default {
  number: 'hBP07-071',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 55 : 0) },
  collabEffect: {
    name: 'おい、お前',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 5, pick: 1, upTo: true,
        match: { kind: 'holomen', color: '紫', level: 'Debut' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加えるDebutの紫ホロメンを選択（任意）',
      });
    },
  },
};
