/** 天音かなた (hSD08-004) 白・2nd・HP180 */
export default {
  number: 'hSD08-004',
  auraArtsPlus(src, holomem, engine) {
    if (engine._zoneOf(src) !== 'center' || engine._zoneOf(holomem) !== 'collab') return 0;
    if (!engine._hasBloomLevel(holomem, 'Debut')) return 0;
    return (holomem.stack[0].tags || []).includes('4期生') ? 40 : 0;
  },
  arts: {
    'きみの背中に追いつけるように': {
      *onDownDealt(ctx) {
        if (ctx.oncePerTurnUsed('hSD08-004-arts')) return;
        const downed = ctx.downedInfo?.holomem || ctx.holomems('opp', { zone: 'center' })[0]?.holomem;
        const zone = ctx.downedInfo?.zone ?? (downed === ctx.opponent.center ? 'center' : null);
        if (zone !== 'center' || !downed || downed.damage < ctx.engine.effectiveHp(downed)) return;
        const targetFilter = (e) => e.holomem !== downed && ctx.isBloomLevel(e.holomem, '2nd');
        if (ctx.findHolomems('opp', targetFilter).length === 0) return;
        ctx.markOncePerTurn('hSD08-004-arts');
        yield* ctx.dealSpecialDamageTo({ target: targetFilter, amount: 40, title: '特殊ダメージ40を与える相手の2ndホロメンを選択' });
      },
    },
  },
};
