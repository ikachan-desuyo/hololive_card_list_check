/**
 * 角巻わため (hBP07-010) 白・1st・HP170
 * コラボエフェクト「みんなー！ 楽しむぞおおー！！！！！」: デッキ上1枚をホロパワー→ホロパワー1枚手札→シャッフル
 */
export default {
  number: 'hBP07-010',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 || player.holoPower.length > 0 ? 55 : 0) },
  collabEffect: {
    name: 'みんなー！ 楽しむぞおおー！！！！！',
    *run(ctx) {
      ctx.millToHoloPower(1);
      if (ctx.player.holoPower.length === 0) return;
      yield* ctx.lookHoloPowerAndPick({
        count: 1, min: 1, max: 1,
        title: 'ホロパワーから手札に加えるカードを選択',
      });
    },
  },
};
