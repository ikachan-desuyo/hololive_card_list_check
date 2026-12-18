/**
 * エリザベス・ローズ・ブラッドフレイム (hBP07-047) 赤・1st・HP120
 * コラボエフェクト「…Very well.」: 推しが〈エリザベス・ローズ・ブラッドフレイム〉ならデッキ上1枚をホロパワーへ
 */
export default {
  number: 'hBP07-047',
  ai: { collabValue: () => 45 },
  collabEffect: {
    name: '…Very well.',
    *run(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'エリザベス・ローズ・ブラッドフレイム')) return;
      ctx.millToHoloPower(1);
    },
  },
};
