/** 小鳥遊キアラ (hBP01-066) 赤・1st */
export default {
  number: 'hBP01-066',
  ai: { roleTags: ['removal'], confirmValue: () => 8 },
  arts: {
    '跪きなさい。': {
      *run(ctx) {
        if (ctx.holomems('opp', { zone: 'collab' }).length === 0) return;
        const paid = yield* ctx.payCost({
          type: 'stackedLower',
          count: 1,
          optional: true,
          title: '重なっているホロメン1枚をアーカイブして相手のコラボホロメンに特殊ダメージ40を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 40 });
      },
    },
  },
};
