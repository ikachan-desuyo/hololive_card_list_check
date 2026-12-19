/**
 * エリザベス・ローズ・ブラッドフレイム (hBP07-047) 赤・1st・HP120
 * コラボエフェクト「…Very well.」: 推しが〈エリザベス・ローズ・ブラッドフレイム〉ならデッキ上1枚をホロパワーへ
 */
export default {
  number: 'hBP07-047',
  ai: { collabValue: ({ engine, player }) => (player.deck.length > 0 && player.oshi && engine._nameIs(player.oshi, 'エリザベス・ローズ・ブラッドフレイム') ? 45 : 0) },
  collabEffect: {
    name: '…Very well.',
    *run(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'エリザベス・ローズ・ブラッドフレイム')) return;
      ctx.millToHoloPower(1);
    },
  },
};
