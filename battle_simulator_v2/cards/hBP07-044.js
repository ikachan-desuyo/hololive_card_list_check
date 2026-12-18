/**
 * 尾丸ポルカ (hBP07-044) 赤・2nd・HP200
 * ギフト「The Show Must Go On」: [センター/コラボ限定]相手ターンにファン付きBuzzダウン時、推し〈尾丸ポルカ〉なら減るライフ-1
 * アーツ「スタッフファーストです！」(120): デッキ上2枚アーカイブ→アーカイブのスタッフ1枚手札に戻せる
 */
export default {
  number: 'hBP07-044',
  triggers: {
    *onAnyDown(ctx) {
      if (!ctx.sourceHolomem || !ctx.nameIs(ctx.sourceHolomem.stack[0], '尾丸ポルカ')) return;
      if (!ctx.inSourceZone('center', 'collab')) return;
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '尾丸ポルカ')) return;
      const di = ctx.downedInfo;
      if (!di || di.ownerIdx !== ctx.playerIdx) return;
      if (!di.holomem.stack[0].buzz || !ctx.hasAttachment(di.holomem, { supportType: 'ファン' })) return;
      di.holomem.lifeReductionOnDown = (di.holomem.lifeReductionOnDown || 0) + 1;
      ctx.log('尾丸ポルカ「The Show Must Go On」: このダウンで減るライフ-1');
    },
  },
  arts: {
    'スタッフファーストです！': {
      *run(ctx) {
        yield* ctx.revealTopDeckAndProcess({ count: 2, useRevealBonus: false, match: () => true, dest: 'archive' });
        yield* ctx.recoverArchiveToHand({
          match: { supportType: 'スタッフ' }, count: 1, optional: true,
          title: '手札に戻すスタッフを選択',
        });
      },
    },
  },
};
