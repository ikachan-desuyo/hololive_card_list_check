/**
 * IRyS (hBP08-012) 白・1st・HP160
 * ブルームエフェクト「希望が照らす轍」: 自ステージのエール1枚をエールデッキ下可→エールデッキ上1枚を自〈IRyS〉へ
 * アーツ「片や天使 片や悪魔」(50): 紫エール付きなら相手センターに特殊20
 */
export default {
  number: 'hBP08-012',
  ai: { bloomValue: ({ engine, player }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => h.cheers.length > 0) ? 45 : 0) },
  bloomEffect: {
    name: '希望が照らす轍',
    *run(ctx) {
      const ret = yield* ctx.returnCheerToCheerDeckBottom({ from: 'stage', count: 1, optional: true });
      if (ret.length === 0) return;
      if (ctx.player.cheerDeck.length === 0 || ctx.findHolomems('self', { name: 'IRyS' }).length === 0) return;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.nameIs(e.top, 'IRyS'),
        title: 'エールを送る自分の〈IRyS〉を選択（希望が照らす轍）',
      });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
  arts: {
    '片や天使 片や悪魔': {
      *run(ctx) {
        if (!ctx.sourceHolomem || ctx.cheerCountOfColor(ctx.sourceHolomem, '紫') === 0) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 });
      },
    },
  },
};
