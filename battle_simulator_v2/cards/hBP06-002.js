/** 響咲リオナ (hBP06-002) 推しホロメン */
const isFlowGlowCard = (top) => !!top && (top.tags || []).includes('FLOW') && (top.tags || []).includes('GLOW');

export default {
  number: 'hBP06-002',
  ai: { roleTags: ['finisher', 'comboPiece'], synergyWith: { tags: ['FLOW', 'GLOW'] } },
  oshiSkill: {
    *run(ctx) {
      yield* ctx.revealTopDeckAndProcess({ count: 2, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
      yield* ctx.addTurnBuff({
        target: { zone: ['center', 'collab'], allTags: ['FLOW', 'GLOW'] },
        select: 'all',
        kind: 'artsPlus',
        amount: 20,
        description: 'このターン、#FLOW GLOW のセンター/コラボホロメンのアーツ+20',
      });
    },
  },
  onDamageDealtOshiSkills: [{
    sp: true,
    cost: 1,
    title: 'SP推しスキル「生き抜いていくんです！」: 相手のライフ-1しますか？',
    canUse(engine, ownerIdx, attackInfo) {
      if (engine.state.players[ownerIdx].deck.length > 5) return false;
      if (!isFlowGlowCard(attackInfo.sourceHolomem?.stack[0])) return false;
      return (attackInfo.downed || []).some((t) => engine._zoneOf(t) === 'center');
    },
    *run(ctx) {
      ctx.reduceOpponentLife(1);
      ctx.log('SP推しスキル「生き抜いていくんです！」: 相手のライフ-1');
    },
  }],
};
