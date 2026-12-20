/** 古石ビジュー (hSD12-010) 紫・1st・HP170 */
export default {
  number: 'hSD12-010',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].archive.some((c) => c.kind === 'holomen') ? 10 : -5) },
  arts: {
    'Your Princess AWAKENS!': {
      *run(ctx) {
        const nonPurple = ctx.sourceHolomem.cheers.filter((c) => !ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('紫'));
        if (nonPurple.length === 0 || !ctx.hasCards('archive', { kind: 'holomen' })) return;
        const ok = yield ctx.confirm('紫以外のエール1枚をアーカイブして、アーカイブのホロメン1枚を手札に戻しますか？', '発動する', '発動しない', {
          intent: 'optionalCheerCost',
          cheerCostType: 'selfCheer',
          cheerCostCount: 1,
          sourceHolomem: ctx.sourceHolomem,
        });
        if (!ok) return;
        const cheer = yield ctx.chooseCard({ cards: nonPurple, title: 'コスト: アーカイブする紫以外のエールを選択', intent: 'discard' });
        if (!cheer) return;
        yield* ctx.archiveCheer(ctx.sourceHolomem, cheer);
        yield* ctx.recoverArchiveToHand({ match: { kind: 'holomen' }, count: 1, title: '手札に戻すアーカイブのホロメンを選択' });
      },
    },
  },
};
