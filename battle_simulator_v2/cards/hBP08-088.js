/**
 * 不知火フレア (hBP08-088) 黄・2nd・HP200
 * ギフト「メロゥ・フラワリー」[T1]: コラボ時に相手センターとコラボに特殊20
 * アーツ「リレーションファンタジー」(140+): [コラボ限定]自センター#3期生なら+30
 */
function* runMellowFlowery(ctx) {
  const key = 'hBP08-088_mellow_flowery';
  if (ctx.oncePerTurnUsed(key)) return;
  if (ctx.findHolomems('opp', { zone: ['center', 'collab'] }).length === 0) return;
  ctx.markOncePerTurn(key);
  yield* ctx.dealSpecialDamageTo({
    target: { zone: ['center', 'collab'] }, select: 'all', amount: 20,
  });
}

export default {
  number: 'hBP08-088',
  ai: { collabValue: ({ engine, player }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return opp?.center || opp?.collab ? 50 : 0; } },
  collabEffect: {
    name: 'メロゥ・フラワリー',
    run: runMellowFlowery,
  },
  triggers: {
    // 効果でコラボポジションに移動した時にも誘発（コラボとしては扱わない移動を含む）
    onMoveToCollab: runMellowFlowery,
  },
  arts: {
    'リレーションファンタジー': {
      dmgBonus: (ctx) =>
        (ctx.inSourceZone('collab') && ctx.player.center && ctx.hasTag(ctx.player.center.stack[0], '3期生') ? 30 : 0),
    },
  },
};
