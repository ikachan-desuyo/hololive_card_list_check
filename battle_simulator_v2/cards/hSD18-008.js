/** 森カリオペ (hSD18-008) 紫・1st・HP140 */
export default {
  number: 'hSD18-008',
  bloomEffect: {
    name: 'ロックンロールリッパー',
    *run(ctx) {
      yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, dest: 'archive' });
    },
  },
  arts: {
    'OK、もう一曲行こう！': {
      *run(ctx) {
        if (!ctx.inSourceZone('center')) return;
        yield* ctx.recoverArchiveToHand({ match: { supportType: 'ツール' }, count: 1, title: 'アーカイブから手札に戻すツールを選択' });
      },
    },
  },
};
