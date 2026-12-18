/** まつたけダンス (hSD15-010) サポート・イベント（#きのこ） */
export default {
  number: 'hSD15-010',
  ai: {
    supportValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '儒烏風亭らでん')) ? 18 : 0),
  },
  support: {
    canUse: (ctx) => ctx.findHolomems('self', { name: '儒烏風亭らでん' }).length > 0,
    *run(ctx) {
      const target = yield ctx.chooseHolomem({ side: 'self', filter: { name: '儒烏風亭らでん' }, title: 'アーツを上げる〈儒烏風亭らでん〉を選択' });
      if (!target) return;
      const has3 = ctx.findHolomems('self', { only: target.holomem, cheerCount: { gte: 3 } }).length > 0;
      const amount = has3 ? 20 : 10;
      yield* ctx.addTurnBuff({ target: { only: target.holomem }, select: 'all', kind: 'artsPlus', amount, description: `このターン、${target.top.name} のアーツ+${amount}` });
    },
  },
};
