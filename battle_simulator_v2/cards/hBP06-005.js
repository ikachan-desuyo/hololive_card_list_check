/** ハコス・ベールズ (hBP06-005) 推しホロメン */
export default {
  number: 'hBP06-005',
  ai: { roleTags: ['draw', 'comboPiece'] },
  oshiSkill: {
    aiSkip: (engine, ownerIdx) => engine.state.players[ownerIdx].usedSpOshiSkillThisGame !== true,
    *run(ctx) {
      if (!ctx.player.usedSpOshiSkillThisGame) return;
      const value = yield* ctx.rollDice();
      ctx.drawUntil(value);
    },
  },
  spOshiSkill: {
    *run(ctx) {
      const value = yield* ctx.rollDice();
      const count = Math.min(value, ctx.player.hand.length);
      if (count > 0) {
        yield* ctx.payCost({ type: 'hand', count, ability: false, title: `アーカイブする手札を ${count} 枚選択` });
      }
    },
  },
};
