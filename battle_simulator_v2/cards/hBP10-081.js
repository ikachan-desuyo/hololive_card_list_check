/** 音乃瀬奏 2nd（hBP10-081） */
function stageCheerTotal(ctx, side) {
  const idx = side === 'opp' ? 1 - ctx.playerIdx : ctx.playerIdx;
  return ctx.holomems(side).reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, idx), 0);
}

export default {
  number: 'hBP10-081',
  // ギフト: ﾎﾎｯ ([コラボポジション限定] 相手ダウン時、推し〈音乃瀬奏〉ならバックへ移動)
  triggers: {
    onOpponentDown(ctx) {
      if (!ctx.inSourceZone('collab')) return;
      if (!ctx.nameIs(ctx.player.oshi, '音乃瀬奏')) return;
      ctx.moveToBack(ctx.sourceHolomem);
    },
  },
  arts: {
    'おまえら、見たか！': {
      dmgBonus: (ctx) => (stageCheerTotal(ctx, 'self') > stageCheerTotal(ctx, 'opp') ? 50 : 0),
    },
  },
  ai: { roleTags: ['finisher', 'comboPiece'], synergyWith: { names: ['音乃瀬奏'], tags: ['ReGLOSS'] } },
};
