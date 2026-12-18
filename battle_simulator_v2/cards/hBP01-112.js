/** わくわくいたずらタイム (hBP01-112) サポート・イベント */
export default {
  number: 'hBP01-112',
  ai: {
    roleTags: ['removal'],
    supportValue({ engine, player }) {
      const opp = engine.state.players.find((p) => p !== player);
      if (!opp?.back?.length) return 0;
      return opp.back.some((h) => engine.effectiveHp(h) - h.damage <= 20) ? 20 : 8;
    },
  },
  support: {
    canUse(ctx) { return ctx.holomems('opp', { zone: 'back' }).length > 0; },
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        branches: [{
          test: (v) => v >= 4,
          *run(c) {
            yield* c.dealSpecialDamageTo({
              target: { zone: 'back' },
              amount: 20,
              noLifeOnDown: true,
              title: '特殊ダメージ20を与える相手のバックホロメンを選択',
            });
          },
        }],
      });
    },
  },
};
