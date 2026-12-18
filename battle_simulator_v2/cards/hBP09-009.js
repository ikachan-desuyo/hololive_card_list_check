/**
 * 大空スバル (hBP09-009) ホロメン・白・Debut (HP: 130)
 * コラボエフェクト「ガーリースバル」:
 *   自分が後攻で最初のターンなら、次の相手のターンの間、自分の〈大空スバル〉全員が
 *   1stホロメンから受けるアーツダメージ-100。
 */
export default {
  number: 'hBP09-009',

  collabEffect: {
    name: 'ガーリースバル',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      ctx.addTurnModifier({
        duration: 'duringOppTurn',
        fromTurn: ctx.state.turn + 1,
        untilTurn: ctx.state.turn + 1,
        kind: 'damageReplaceReceived',
        matchKind: 'arts',
        isReduction: true,
        ownerIdx: ctx.playerIdx,
        match: (h) => ctx.engine._nameIs(h?.stack?.[0], '大空スバル'),
        canApply: (ev, eng) => !!ev.sourceHolomem && eng._hasBloomLevel(ev.sourceHolomem, '1st'),
        apply: (ev) => Math.max(0, ev.amount - 100),
        description: '次の相手ターン、〈大空スバル〉が1stホロメンから受けるアーツダメージ-100',
      });
    },
  },

  ai: {
    roleTags: ['wall'],
    synergyWith: { names: ['大空スバル'], tags: ['2期生'] },
  },
};
