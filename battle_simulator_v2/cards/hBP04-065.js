/** 古石ビジュー (hBP04-065) 紫・1st */
export default {
  number: 'hBP04-065',
  ai: { roleTags: ['draw', 'finisher'], bloomValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => (h.cheers || []).some((c) => engine.effects.cheerEffectiveColors(h, c).has('赤'))) && player.deck.length > 0 ? 28 : 0), },
  bloomEffect: {
    name: '絶世の輝き',
    *run(ctx) {
      const hasRed = (e) => e.holomem.cheers.some((c) => ctx.cheerEffectiveColors(e.holomem, c).has('赤'));
      if (ctx.holomems('self', hasRed).length === 0) return;
      if (!(yield ctx.confirm('赤エール1枚をアーカイブして2枚引きますか？', '発動する', '発動しない', {
        intent: 'optionalCheerCost',
        cheerCostType: 'stageCheer',
        cheerCostCount: 1,
        sourceHolomem: ctx.sourceHolomem,
      }))) return;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: hasRed,
        title: '赤エールをアーカイブするホロメンを選択',
      });
      if (!target) return;
      const reds = target.holomem.cheers.filter((c) => ctx.cheerEffectiveColors(target.holomem, c).has('赤'));
      const cheer = yield ctx.chooseCard({ cards: reds, title: 'アーカイブする赤エールを選択' });
      if (!cheer) return;
      yield* ctx.archiveCheer(target.holomem, cheer);
      ctx.draw(2);
    },
  },
  arts: {
    '鉱石と採掘者': {
      dmgBonus: (ctx) => ctx.hasCards('archive', { kind: 'cheer', color: '赤' }) ? 20 : 0,
    },
  },
};
