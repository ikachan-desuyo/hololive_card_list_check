/** 大空スバル (hBP06-081) 黄・2nd */
export default {
  number: 'hBP06-081',
  ai: { roleTags: ['search', 'ramp'], synergyWith: { names: ['大空スバル'] }, bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '大空スバル') && engine._stageHolomems(player).some((h) => (h.cheers || []).length > 0) && player.deck.length > 0 ? 22 : 0), },
  bloomEffect: {
    name: '出動！ ドタバタ大空警察!!',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '大空スバル')) return;
      const paid = yield* ctx.payCost({
        type: 'stageCheer',
        count: 1,
        optional: true,
        title: 'ステージのエール1枚をアーカイブして〈大空スバル〉をサーチしますか？',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { name: '大空スバル' },
        count: 1,
        title: '手札に加える〈大空スバル〉を選択',
      });
    },
  },
  arts: {
    'GUILTY or INNOCENT': {
      *run(ctx) {
        if (ctx.player.life.length > 3 || ctx.player.cheerDeck.length === 0) return;
        const n = ctx.sourceHolomem?.cheers.length || 0;
        if (n <= 0 || ctx.findHolomems('self', { color: '黄' }).length === 0) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: { color: '黄' },
          title: `エールデッキの上から最大${n}枚を送る黄ホロメン1人を選択（送らないも可）`,
          optional: true,
        });
        if (!target) return;
        for (let i = 0; i < n && ctx.player.cheerDeck.length > 0; i++) {
          if (i > 0 && !(yield ctx.confirm(`もう1枚 ${target.top.name} にエールを送りますか？（残り${n - i}枚）`, '送る', 'やめる'))) break;
          ctx.sendCheerFromCheerDeckTop(target.holomem);
        }
      },
    },
  },
};
