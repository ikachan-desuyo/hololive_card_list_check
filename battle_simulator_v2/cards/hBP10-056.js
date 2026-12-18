/** 水宮枢 1st（hBP10-056） */
function effectiveBatonColorless(eng, holomem, ownerIdx) {
  if (!holomem) return 0;
  const base = (holomem.stack[0]?.batonTouch || []).filter((c) => c === '無色').length;
  const red = eng.effects?.batonCostReduction?.(holomem, ownerIdx)?.['無色'] || 0;
  return Math.max(0, base - red);
}

export default {
  number: 'hBP10-056',
  bloomEffect: {
    name: '8の段言ってみて',
    *run(ctx) {
      const key = 'hBP10-056:bloom:8の段言ってみて';
      if (ctx.oncePerTurnUsed(key)) return;
      ctx.markOncePerTurn(key);
      if (effectiveBatonColorless(ctx.engine, ctx.opponent.center, 1 - ctx.playerIdx) >= 3) {
        yield* ctx.dealSpecialDamageTo({ target: null, amount: 20 });
      }
    },
  },
  ai: { roleTags: ['removal', 'disrupt'], synergyWith: { names: ['水宮枢'], tags: ['FLOW', 'GLOW'] } },
};
