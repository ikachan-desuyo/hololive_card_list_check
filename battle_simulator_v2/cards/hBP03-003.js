/** さくらみこ (hBP03-003) 推しホロメン・赤 */
export default {
  number: 'hBP03-003',
  ai: { roleTags: ['recycle', 'draw'], synergyWith: { names: ['35P', 'さくらみこ'] } },
  oshiSkill: {
    aiSkip(engine, ownerIdx) {
      return !engine.state.players[ownerIdx].archive.some((c) => engine._nameIs(c, '35P'));
    },
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを振りますか？',
        branches: [{
          test: () => true,
          *run(c, roll) {
            const count = (roll === 3 || roll === 5) ? 2 : 1;
            yield* c.recoverArchiveToHand({
              match: { name: '35P' },
              count,
              title: `アーカイブから手札に戻す〈35P〉を選択（${count}枚）`,
            });
          },
        }],
      });
    },
  },
  spOshiSkill: {
    canUse(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !!p.center && engine._hasColor(p.center, '赤');
    },
    aiSkip: (engine, idx) => {
      const p = engine.state.players[idx];
      return p.deck.length === 0 || p.hand.length >= 6;
    },
    ai: {
      value({ player }) {
        if (player.deck.length === 0 || player.hand.length >= 6) return -10;
        return player.hand.length <= 2 ? 32 : player.hand.length <= 3 ? 20 : -5;
      },
    },
    *run(ctx) {
      if (ctx.player.hand.length > 0) {
        yield* ctx.returnCardsToDeck({
          from: 'hand',
          min: 0,
          max: ctx.player.hand.length,
          dest: 'bottom',
          order: true,
          title: 'デッキの下に戻す手札を選択（好きな枚数）',
        });
      }
      ctx.drawUntil(5);
    },
  },
};
