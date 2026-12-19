/** 一条莉々華（推し / hBP10-005 / ライフ10） */
export default {
  number: 'hBP10-005',
  oshiStageSkill: {
    // 社長の一手: 終了時にライフ上1をエールデッキ下（ライフ3以下＆コラボ〈一条莉々華〉なら免除）
    onTurnEnd(ctx) {
      const p = ctx.player;
      if (p.life.length <= 3 && p.collab && ctx.nameIs(p.collab.stack[0], '一条莉々華')) {
        ctx.log('社長の一手: ライフ3以下＆コラボ〈一条莉々華〉のため戻さない');
        return;
      }
      ctx.returnLifeTopToCheerDeckBottom(1);
    },
  },
  oshiSkill: {
    cost: 2,
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    *run(ctx) {
      ctx.draw(3);
      if (!ctx.usedSupportNamed('限界飯') && ctx.player.hand.length > 0) {
        yield* ctx.payCost({
          type: 'hand',
          min: Math.min(2, ctx.player.hand.length),
          max: Math.min(2, ctx.player.hand.length),
          ability: true,
        });
      }
    },
  },
  ai: {
    roleTags: ['draw', 'comboPiece'],
    synergyWith: { names: ['一条莉々華', '限界飯'], tags: ['ReGLOSS'] },
  },
};
