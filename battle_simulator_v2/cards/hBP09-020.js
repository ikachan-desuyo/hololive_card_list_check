/**
 * 轟はじめ (hBP09-020) ホロメン・白・2nd (HP: 190)
 * ギフト「奇想天外な盤面」:
 *   このホロメンはリセットステップでお休みしない。
 * アーツ「悟ればいいんだ！」(白 60):
 *   [コラボポジション限定]このターンの間、自分のセンターホロメンのアーツに必要な白-1。
 */
export default {
  number: 'hBP09-020',

  skipResetRest: true,

  arts: {
    '悟ればいいんだ！': {
      *run(ctx) {
        if (!ctx.inSourceZone('collab')) return;
        const center = ctx.player.center;
        if (!center) return;
        yield* ctx.addTurnBuff({
          target: { only: center },
          select: 'all',
          kind: 'artsCostDelta',
          amount: 0,
          extra: { color: '白', delta: -1 },
          description: `このターン、${center.stack[0].name} のアーツに必要な白-1`,
        });
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'wall'],
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
  },
};
