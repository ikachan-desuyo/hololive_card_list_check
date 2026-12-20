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
    aiSkip: (engine, idx) => {
      const p = engine.state.players[idx];
      // 手札が多い時に暴発させない（手札2枚以下で『混沌の化身』を解放する時のみ）
      return p.hand.length > 2 || p.deck.length < 4;
    },
    ai: {
      value({ player }) {
        return player.hand.length <= 1 && player.deck.length >= 4 ? 14 : -12;
      },
    },
    *run(ctx) {
      const value = yield* ctx.rollDice();
      const count = Math.min(value, ctx.player.hand.length);
      if (count > 0) {
        yield* ctx.payCost({ type: 'hand', count, ability: false, title: `アーカイブする手札を ${count} 枚選択` });
      }
    },
  },
};
