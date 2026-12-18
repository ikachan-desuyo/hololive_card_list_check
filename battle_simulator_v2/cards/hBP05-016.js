/** 兎田ぺこら (hBP05-016) 白・2nd */
export default {
  number: 'hBP05-016',
  ai: { roleTags: ['draw', 'finisher'] },
  triggers: {
    *onArtsUse(ctx) {
      const h = ctx.sourceHolomem;
      if (!h) return;
      const sum = h._saikyoMegamiDiceSum;
      delete h._saikyoMegamiDiceSum;
      if (sum == null) return;
      ctx.draw(sum % 2 === 1 ? 1 : 2);
    },
  },
  arts: {
    'ウーサペコラを崇めるぺこ': {
      *run(ctx) {
        const h = ctx.sourceHolomem;
        const stacked = Math.max(0, (h?.stack.length || 1) - 1);
        let sum = 0;
        let rolled = 0;
        for (let i = 0; i < stacked; i++) {
          if (!(yield ctx.confirm(`サイコロを振りますか？（残り${stacked - i}回振れる）`, '振る', '振らない'))) break;
          const v = yield* ctx.rollDice();
          ctx.markOncePerTurn('兎田ぺこら:diceRolled');
          sum += v;
          rolled++;
        }
        if (sum > 0) ctx.addArtBonus(sum * 10, `サイコロの合計${sum}`);
        if (h) h._saikyoMegamiDiceSum = rolled > 0 ? sum : null;
      },
    },
  },
};
