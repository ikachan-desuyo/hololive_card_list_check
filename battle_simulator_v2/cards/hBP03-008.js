/** アユンダ・リス (hBP03-008) 推しホロメン・黄 */
export default {
  number: 'hBP03-008',
  ai: { roleTags: ['draw', 'finisher'], synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] } },
  onDownOshiSkill: {
    cost: 2,
    title: '推しスキル「ホロライブID一家」: デッキを1枚引きますか？',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      const top = downedHolomem.stack[0];
      return p.usedOshiSkillThisTurn < engine._oshiSkillCap(ownerIdx)
        && p.holoPower.length >= 2
        && (top?.tags || []).includes('ID1期生');
    },
    *run(ctx) {
      ctx.draw(1);
      ctx.log('推しスキル「ホロライブID一家」: デッキを1枚引いた');
    },
  },
  spOshiSkill: {
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (engine.state.firstPlayer === idx && p.turnCount === 1) return true;
      return ![p.center, p.collab].some((h) => h && !h.rested && engine._nameIs(h.stack[0], 'アユンダ・リス') && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
    },
    *run(ctx) {
      const targets = ctx.holomems('self', (e) => ctx.nameIs(e.top, 'アユンダ・リス')).map((e) => e.holomem);
      if (targets.length === 0) return;
      const targetUids = targets.map((h) => h.uid).filter((u) => u != null);
      ctx.addTurnModifier({
        kind: 'artsPlus',
        amount: 50,
        ownerIdx: ctx.playerIdx,
        ...(targetUids.length === targets.length ? { targetUids } : {}),
        match: (h) => targets.includes(h),
        description: 'このターンの間、自分のステージの〈アユンダ・リス〉全員のアーツ+50',
      });
    },
  },
};
