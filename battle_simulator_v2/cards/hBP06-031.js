/** 姫森ルーナ (hBP06-031) 緑・2nd */
export default {
  number: 'hBP06-031',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['姫森ルーナ', 'ルーナイト'] }, bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '姫森ルーナ') && engine._stageHolomems(player).some((h) => (h.attachments || []).some((a) => engine._nameIs(a, 'ルーナイト'))) ? 26 : 0), },
  bloomEffect: {
    name: 'んなっしょい！',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '姫森ルーナ')) return;
      const condMet = ctx.player.cheerDeck.length > 0 && ctx.findHolomems('self', { name: '姫森ルーナ' }).length > 0;
      const paid = yield* ctx.payCost({
        type: 'attachment',
        match: { name: 'ルーナイト' },
        min: 1,
        max: 2,
        optional: true,
        condMet,
        title: 'ステージの〈ルーナイト〉をアーカイブしてエールを送りますか？',
      });
      if (!paid.paid || ctx.player.cheerDeck.length === 0) return;
      const targets = ctx.findHolomems('self', { name: '姫森ルーナ' });
      if (targets.length === 0) return;
      const target = targets.length === 1
        ? targets[0]
        : yield ctx.chooseHolomem({
          side: 'self',
          filter: { name: '姫森ルーナ' },
          title: `エールを${paid.count}枚送る〈姫森ルーナ〉1人を選択`,
        });
      if (!target) return;
      for (let i = 0; i < paid.count && ctx.player.cheerDeck.length > 0; i++) {
        ctx.sendCheerFromCheerDeckTop(target.holomem);
      }
    },
  },
  arts: {
    'ずっと一緒なのらね': {
      dmgBonus: (ctx) => (ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, 'ルーナイト')).length >= 2 ? 50 : 0,
    },
  },
};
