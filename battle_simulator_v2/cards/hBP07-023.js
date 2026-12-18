/**
 * 大神ミオ (hBP07-023) 緑・Debut・HP120
 * コラボエフェクト「占いパワー注入！」: 後攻1T目ならデッキ上3枚→1枚手札・残り好きな順で上戻し
 */
export default {
  number: 'hBP07-023',
  ai: { collabValue: () => 65 },
  collabEffect: {
    name: '占いパワー注入！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.lookTopDeckAndPick({
        count: 3, pick: 1, upTo: false, dest: 'hand', rest: 'top', orderRest: true,
        title: 'デッキの上から3枚のうち1枚を手札に加える',
      });
    },
  },
};
