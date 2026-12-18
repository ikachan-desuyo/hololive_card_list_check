/**
 * シオリ・ノヴェラ (hBP07-059) 青・Debut・HP120
 * コラボエフェクト「It's Time to Play Dress-up!」: 後攻1T目ならアーカイブのサポート1枚を手札へ
 * アーツ「A Cozy, Spooky Night Together」(10): 相手1人に特殊10
 */
export default {
  number: 'hBP07-059',
  ai: { collabValue: () => 65 },
  collabEffect: {
    name: "It's Time to Play Dress-up!",
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'support' },
        count: 1,
        title: 'アーカイブから手札に戻すサポートカードを選択',
      });
    },
  },
  arts: {
    'A Cozy, Spooky Night Together': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ target: {}, amount: 10 });
      },
    },
  },
};
