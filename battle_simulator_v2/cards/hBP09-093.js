/**
 * 応援するホロリス (hBP09-093) サポート・イベント
 * 自分のステージのエール1～2枚を選び、自分のホロメンに割り振って付け替える。
 * その後、自分のエールが付いているホロメンが4人以上いるなら、
 * 自分のアーカイブのエール1枚を自分のホロメンに送る。
 */
export default {
  number: 'hBP09-093',

  support: {
    canUse(ctx) {
      const hs = ctx.holomems('self');
      return hs.length >= 2 && hs.some((e) => e.holomem.cheers.length > 0);
    },
    *run(ctx) {
      yield* ctx.moveCheers({
        min: 1,
        max: 2,
        distribute: true,
        optional: false,
        title: '割り振って付け替えるエールを選択',
      });
      if (ctx.findHolomems('self', { cheerCount: { gte: 1 } }).length >= 4) {
        yield* ctx.sendCheerFromArchive({
          count: 1,
          optional: false,
        });
      }
    },
  },

  ai: {
    roleTags: ['ramp', 'recycle'],
    playValue: ({ player }) => (player.archive.some((c) => c.kind === 'cheer') ? 3 : 1),
  },
};
