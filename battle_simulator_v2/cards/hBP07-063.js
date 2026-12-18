/**
 * AZKi (hBP07-063) 紫・Debut・HP120
 * コラボエフェクト「ドキドキ夜キャンプ…」: 後攻1T目＆推し〈AZKi〉なら相手ステージのエール1枚を相手エールデッキ下へ
 */
export default {
  number: 'hBP07-063',
  ai: { collabValue: () => 65 },
  collabEffect: {
    name: 'ドキドキ夜キャンプ…',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond() && !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, 'AZKi'),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'AZKi')) return;
      yield* ctx.returnCheerToCheerDeckBottom({ from: 'stage', side: 'opp', count: 1 });
    },
  },
};
