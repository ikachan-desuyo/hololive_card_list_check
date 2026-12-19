/**
 * モココ・アビスガード (hBP08-037) 赤・1st・HP170
 * ブルームエフェクト「トゥインクル・アイドル」: 自〈フワワ〉在なら相手センター/コラボに特殊20
 * アーツ「がんBAUるねー！」(30): 青エール2+ならエールデッキ上1枚を自〈フワワ〉へ (FUWAMOCO赤→青対応)
 */
export default {
  number: 'hBP08-037',
  ai: { bloomValue: ({ engine, player }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], 'フワワ・アビスガード')) && (opp?.center || opp?.collab) ? 45 : 0; }, cheerGain: 1 },
  bloomEffect: {
    name: 'トゥインクル・アイドル',
    *run(ctx) {
      if (ctx.findHolomems('self', { name: 'フワワ・アビスガード' }).length === 0) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] }, amount: 20,
        title: '特殊ダメージ20を与える相手のセンター/コラボホロメンを選択',
      });
    },
  },
  arts: {
    'がんBAUるねー！': {
      *run(ctx) {
        if (!ctx.sourceHolomem || ctx.cheerCountOfColor(ctx.sourceHolomem, '青') < 2) return;
        const fuwawa = ctx.findHolomems('self', { name: 'フワワ・アビスガード' });
        if (fuwawa.length === 0) return;
        const dest = fuwawa.length === 1
          ? fuwawa[0]
          : yield ctx.chooseHolomem({
            side: 'self',
            filter: (e) => ctx.nameIs(e.top, 'フワワ・アビスガード'),
            title: 'エールを送る〈フワワ・アビスガード〉を選択',
            intent: 'cheerTarget',
          });
        if (dest) ctx.sendCheerFromCheerDeckTop(dest.holomem);
      },
    },
  },
};
