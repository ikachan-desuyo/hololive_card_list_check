/**
 * BAZO (hBP07-105) サポート・マスコット
 * アーツ+10。〈ベスティア・ゼータ〉ならアーツ使用時にアーカイブのファン1枚を手札に戻せる
 */
export default {
  number: 'hBP07-105',
  attached: { artsPlus: () => 10 },
  triggers: {
    *onArtsUse(ctx) {
      if (!ctx.sourceHolomem || !ctx.nameIs(ctx.sourceHolomem.stack[0], 'ベスティア・ゼータ')) return;
      yield* ctx.recoverArchiveToHand({
        match: { supportType: 'ファン' }, count: 1, optional: false,
        title: 'アーカイブから手札に戻すファンを選択',
      });
    },
  },
};
