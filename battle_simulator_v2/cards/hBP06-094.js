/** ワークアウト (hBP06-094) サポート・イベント・LIMITED */
export default {
  number: 'hBP06-094',
  ai: { roleTags: ['finisher'] },
  support: {
    canUse: (ctx) => !!ctx.player.collab || !ctx.opponent.collab,
    *run(ctx) {
      const target = yield ctx.chooseHolomem({ side: 'self', title: 'アーツを強化するホロメンを選択' });
      if (!target) return;
      const amount = (target.top.buzz || ctx.isBloomLevel(target.holomem, '2nd')) ? 50 : 20;
      yield* ctx.addTurnBuff({ target: { only: target.holomem }, select: 'all', kind: 'artsPlus', amount });
    },
  },
};
