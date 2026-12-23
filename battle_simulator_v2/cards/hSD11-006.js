/** 虎金妃笑虎 (hSD11-006) 黄・2nd・HP210 */
export default {
  number: 'hSD11-006',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 14 : -5) },
  triggers: {
    *onPerformanceStepStart(ctx) {
      if (ctx.state.turnPlayer !== ctx.playerIdx) return;
      const fgMatch = { kind: 'holomen', allTags: ['FLOW', 'GLOW'] };
      const cheerMatch = { kind: 'cheer', color: '黄' };
      if (!ctx.hasCards('hand', fgMatch) || !ctx.hasCards('archive', cheerMatch)) return;
      if (ctx.findHolomems('self', { name: '虎金妃笑虎' }).length === 0) return;
      const paid = yield* ctx.payCost({ type: 'hand', match: fgMatch, count: 1, optional: true, title: '手札の#FLOW GLOWホロメンをアーカイブして黄エールを送りますか？' });
      if (!paid.paid) return;
      yield* ctx.sendCheerFromArchive({ match: cheerMatch, target: { name: '虎金妃笑虎' }, count: 1, title: '〈虎金妃笑虎〉に送る黄エールを選択' });
    },
  },
  arts: {
    '虎嘯風生': {
      *run(ctx) {
        const archived = yield ctx.chooseCards({
          cards: [...ctx.sourceHolomem.cheers], min: 0,
          title: 'このアーツ+40するためアーカイブするエールを選択（好きな枚数）',
          intent: 'discard',
          costReward: { bonusArtDmgPerCard: 40, respectCheerMultiplier: true, isCheerCost: true },
        });
        let counted = 0;
        for (const cheer of archived) {
          const w = ctx.engine.effects?.cheerCountMultiplier
            ? (ctx.engine.effects.cheerCountMultiplier(ctx.sourceHolomem, ctx.playerIdx, cheer) || 1)
            : 1;
          yield* ctx.archiveCheer(ctx.sourceHolomem, cheer);
          if (!ctx.sourceHolomem.cheers.includes(cheer)) counted += w;
        }
        if (counted > 0) ctx.addArtBonus(counted * 40, `エール${counted}枚分をアーカイブ`);
      },
    },
  },
};
