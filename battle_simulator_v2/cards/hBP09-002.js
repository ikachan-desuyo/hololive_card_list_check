/**
 * 轟はじめ (hBP09-002) 推しホロメン・白 (LIFE: 5)
 * 推しステージスキル「目指せ、宇宙一の番長！」[ターンに1回]:
 *   自分の〈轟はじめ〉がバトンタッチした時、自分のデッキの上から1枚をホロパワーにする。
 * 推しスキル「ウケたらなお好し、スベるも好し」[ホロパワー：-X][ターンに1回]:
 *   自分のセンターの〈轟はじめ〉を選ぶ。このターンの間、この能力でアーカイブしたホロパワー1枚につき、
 *   選んだホロメンのアーツ+10。さらに、7枚以上なら、このターンの間、自分のステージの〈轟はじめ〉全員のアーツ+100。
 */
export default {
  number: 'hBP09-002',

  oshiStageSkill: {
    *onBatonTouch(ctx, info) {
      if (!info?.from || !ctx.nameIs(info.from.stack[0], '轟はじめ')) return;
      if (ctx.player.deck.length === 0) return;
      yield* ctx.withOncePerTurn('hBP09-002:oshiStage', () => {
        ctx.millToHoloPower(1);
      });
    },
  },

  oshiSkill: {
    name: 'ウケたらなお好し、スベるも好し',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      const c = p.center;
      if (engine.state.firstPlayer === idx && p.turnCount === 1) return true;
      return !c || c.rested || !engine._nameIs(c.stack[0], '轟はじめ') || p.holoPower.length < 1;
    },
    *run(ctx) {
      const x = ctx.payX || 0;
      const center = ctx.player.center;
      if (!center || !ctx.nameIs(center.stack[0], '轟はじめ')) return;
      if (x > 0) {
        yield* ctx.addTurnBuff({
          target: { only: center },
          select: 'all',
          kind: 'artsPlus',
          amount: x * 10,
          description: `ウケたらなお好し、スベるも好し（${center.stack[0].name} アーツ+${x * 10}）`,
        });
      }
      if (x >= 7) {
        yield* ctx.addTurnBuff({
          target: { name: '轟はじめ' },
          select: 'all',
          kind: 'artsPlus',
          amount: 100,
          description: 'ウケたらなお好し、スベるも好し（〈轟はじめ〉全員アーツ+100）',
        });
      }
    },
  },

  ai: {
    roleTags: ['ramp', 'finisher'],
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
    confirmValue: ({ player }) => (player.holoPower.length >= 7 ? 5 : 1),
  },
};
