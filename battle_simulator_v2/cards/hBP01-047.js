/** AZKi (hBP01-047) 緑・2nd */
export default {
  number: 'hBP01-047',
  ai: { roleTags: ['ramp'] },
  bloomEffect: {
    name: 'いのちの軌跡',
    *run(ctx) {
      ctx.heal(ctx.sourceHolomem, 40);
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？（奇数なら緑エールをこのホロメンに送れる）',
        branches: [{
          test: (v) => v % 2 === 1,
          *run(c) {
            yield* c.sendCheerFromArchive({
              match: { kind: 'cheer', color: '緑' },
              target: { self: true },
              min: 0,
              max: 3,
              optional: true,
              title: 'このホロメンに送る緑エールを選択（0～3枚）',
            });
          },
        }],
      });
    },
  },
};
