/**
 * フロンティアスピリット (hBP07-100) サポート・イベント
 * [T1] アーカイブの〈AZKi〉1枚手札→アーカイブの〈フロンティアスピリット〉1枚につきエール1枚を自〈AZKi〉1人にまとめて送る (Q610-612)
 */
const AZKI_HOLOMEN = { kind: 'holomen', name: 'AZKi' };
const FS_MATCH = { name: 'フロンティアスピリット' };

export default {
  number: 'hBP07-100',
  ai: { supportValue: () => 38, cheerGain: 1 },
  support: {
    canUse(ctx) {
      if (ctx.oncePerTurnUsed('hBP07-100:フロンティアスピリット')) return false;
      const canRecover = ctx.hasCards('archive', AZKI_HOLOMEN);
      const canCheer = ctx.hasCards('archive', FS_MATCH)
        && ctx.hasCards('archive', { kind: 'cheer' })
        && ctx.findHolomems('self', { name: 'AZKi' }).length > 0;
      return canRecover || canCheer;
    },
    *run(ctx) {
      ctx.markOncePerTurn('hBP07-100:フロンティアスピリット');
      yield* ctx.recoverArchiveToHand({
        match: AZKI_HOLOMEN, count: 1,
        title: '手札に戻す〈AZKi〉を選択（アーカイブ）',
      });
      const fsCount = ctx.countCards('archive', FS_MATCH);
      if (fsCount === 0) return;
      yield* ctx.sendCheerFromArchive({
        target: { name: 'AZKi' }, count: fsCount, singleTarget: true,
        title: `〈AZKi〉に送るエールを選択（アーカイブ・最大${fsCount}枚）`,
      });
    },
  },
};
