/** スゴイパソコン (hSD01-019) サポート・アイテム・LIMITED */
export default {
  number: 'hSD01-019',
  ai: {
    roleTags: ['search'],
    supportValue({ engine, player }) {
      const totalCheers = engine._stageHolomems(player).reduce((s, h) => s + (h.cheers?.length || 0), 0);
      return totalCheers >= 2 ? 22 : 0;
    },
  },
  support: {
    canUse: (ctx) => ctx.holomems('self', { cheerCount: { gte: 1 } }).length > 0,
    *run(ctx) {
      const paid = yield* ctx.payCost({ type: 'stageCheer', count: 1, title: 'コスト: アーカイブする自分のステージのエール1枚を選択' });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', buzz: false, level: ['1st', '2nd'] },
        count: 1,
        title: '手札に加える Buzz以外の[1stか2nd]ホロメンを選択',
      });
    },
  },
};
