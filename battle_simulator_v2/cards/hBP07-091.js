/**
 * ライブスタッフ (hBP07-091) サポート・スタッフ
 * コスト: 自ステージのエール1枚をアーカイブ
 * 効果: アーカイブのファン1枚を自ホロメンに付ける→付けたならアーカイブのホロメン1枚を手札へ
 */
export default {
  number: 'hBP07-091',
  ai: { supportValue: ({ player }) => (player.archive.some((c) => c.supportType === 'ファン') ? 35 : 0) },
  support: {
    canUse: (ctx) => ctx.holomems('self').some((e) => e.holomem.cheers.length > 0),
    *run(ctx) {
      const paid = yield* ctx.payCost({ type: 'stageCheer', count: 1, title: 'アーカイブするエールを選択（コスト）' });
      if (!paid.paid) return;
      const attached = yield* ctx.recoverArchiveToAttach({
        match: { supportType: 'ファン' }, count: 1, optional: false,
        title: '付けるファンを選択（アーカイブ）',
      });
      if (attached.length === 0) return;
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen' }, count: 1,
        title: '手札に戻すホロメンを選択（アーカイブ）',
      });
    },
  },
};
