/** 兎田ぺこら (hBP05-014) 白・Debut */
export default {
  number: 'hBP05-014',
  ai: { roleTags: ['draw'] },
  arts: {
    'かわいいぺこか？': {
      *run(ctx) {
        yield* ctx.rollDiceFlow({
          count: 1,
          optional: true,
          title: 'サイコロを振りますか？',
          branches: [{
            test: (v) => { ctx.markOncePerTurn('兎田ぺこら:diceRolled'); return v % 2 === 0; },
            run: (c) => c.draw(1),
          }],
        });
      },
    },
  },
};
