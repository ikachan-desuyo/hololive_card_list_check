/** 猫又おかゆ (hSD03-006) 青・1st・HP140 */
export default {
  number: 'hSD03-006',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].center?.cheers?.length >= 2 ? 12 : -5) },
  arts: {
    'しゃー': {
      *run(ctx) {
        const blues = ctx.sourceHolomem.cheers.filter((c) => ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('青'));
        if (blues.length === 0) return;
        const ok = yield ctx.confirm('青エール1枚をアーカイブして特殊ダメージ10を与えますか？');
        if (!ok) return;
        const cheer = yield ctx.chooseCard({ cards: blues, title: 'アーカイブする青エールを選択', intent: 'discard' });
        if (!cheer) return;
        yield* ctx.archiveCheer(ctx.sourceHolomem, cheer);
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 10 });
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, amount: 10, title: '特殊ダメージ10を与える相手のバックホロメンを選択' });
      },
    },
  },
};
