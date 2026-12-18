/** 星街すいせい (hBP05-037) 赤・2nd */
export default {
  number: 'hBP05-037',
  ai: { roleTags: ['ramp', 'finisher'] },
  arts: {
    'Non-Limit Boost': {
      *run(ctx) {
        const h = ctx.sourceHolomem;
        const colors = new Set();
        for (const ch of h?.cheers || []) {
          for (const col of ctx.cheerEffectiveColors(h, ch)) colors.add(col);
        }
        const hasRed = colors.has('赤');
        const hasBlue = colors.has('青');
        const max = (hasRed && hasBlue) ? 2 : (hasRed || hasBlue) ? 1 : 0;
        if (max === 0 || !h) return;
        yield* ctx.sendCheerFromArchive({
          target: { self: true },
          min: 0,
          max,
          optional: true,
          title: `このホロメンに送るエールを選択（最大${max}枚・任意）`,
        });
      },
    },
    'Shout in Crisis': {
      *run(ctx) {
        yield* ctx.payCost({ type: 'selfCheer', all: true });
      },
    },
  },
};
