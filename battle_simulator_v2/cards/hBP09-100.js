/**
 * ノエルの特盛牛丼 (hBP09-100) サポート・イベント (#食べ物)
 * 自分のステージの〈白銀ノエル〉1人を選ぶ。このターンの間、選んだホロメンのアーツ+10。
 * さらに、選んだホロメンがBuzzホロメンか2ndホロメンなら、そのホロメンのHP50回復。
 */
export default {
  number: 'hBP09-100',

  support: {
    canUse(ctx) {
      return ctx.findHolomems('self', { name: '白銀ノエル' }).length > 0;
    },
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '白銀ノエル' },
        title: 'アーツ+10する〈白銀ノエル〉を選択',
      });
      if (!target) return;
      yield* ctx.addTurnBuff({
        target: { only: target.holomem },
        select: 'all',
        kind: 'artsPlus',
        amount: 10,
        description: `ノエルの特盛牛丼（${target.top.name} アーツ+10）`,
      });
      if (target.top.buzz || ctx.isBloomLevel(target.holomem, '2nd')) {
        ctx.heal(target.holomem, 50);
      }
    },
  },

  ai: {
    roleTags: ['finisher', 'wall'],
    synergyWith: { names: ['白銀ノエル'], tags: ['3期生', '食べ物'] },
    playValue: ({ player }) => (player.center?.damage >= 30 ? 4 : 2),
  },
};
