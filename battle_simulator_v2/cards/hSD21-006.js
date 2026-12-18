/**
 * 熱千めら (hSD21-006) 1st・紫・#アソビ★まわり隊！
 * ギフト「ご利益パワー」:
 *   このホロメンがダウンした時、このホロメンのエール1～2枚を選び、
 *   自分の他のホロメンに割り振って付け替えられる。
 */
export default {
  number: 'hSD21-006',
  triggers: {
    *onDown(ctx) {
      const h = ctx.sourceHolomem;
      if (!h || h.cheers.length === 0) return;
      if (ctx.findHolomems('self', { excludeSelf: true }).length === 0) return;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true },
        min: 0,
        max: 2,
        distribute: true,
        optional: true,
        excludeSameHost: true,
        title: '他のホロメンに付け替えるエールを選択',
      });
    },
  },
  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['熱千めら'] },
  },
};
