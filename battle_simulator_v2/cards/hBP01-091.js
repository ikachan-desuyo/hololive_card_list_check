/** ムーナ・ホシノヴァ (hBP01-091) 青・1st・Buzz */
export default {
  number: 'hBP01-091',
  ai: {
    roleTags: ['removal'],
    confirmValue: ({ engine, idx }) => (engine.state.players[1 - idx].back.length > 0 ? 12 : -10),
  },
  arts: {
    'ムーンナイトディーバ': {
      *run(ctx) {
        if (ctx.holomems('opp', { zone: 'back' }).length === 0) return;
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          match: (c) => {
            const eff = ctx.cheerEffectiveColors(ctx.sourceHolomem, c);
            return eff.has('緑') || eff.has('青');
          },
          count: 1,
          optional: true,
          title: '緑か青エール1枚をアーカイブして相手バックに特殊ダメージ30を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          amount: 30,
          title: '特殊ダメージ30を与える相手バックホロメンを選択',
        });
      },
    },
  },
};
