/** 水宮枢 2nd（hBP10-058） */
function effectiveBatonColorless(eng, holomem, ownerIdx) {
  if (!holomem) return 0;
  const base = (holomem.stack[0]?.batonTouch || []).filter((c) => c === '無色').length;
  const red = eng.effects?.batonCostReduction?.(holomem, ownerIdx)?.['無色'] || 0;
  return Math.max(0, base - red);
}

export default {
  number: 'hBP10-058',
  collabEffect: {
    name: 'もちうまい',
    *run(ctx) {
      yield* ctx.swapStage('opp', { zone: 'back', damageTaken: { gte: 100 } }, { zone: 'center' });
    },
  },
  arts: {
    'ぴゃーーーーーーーー': {
      *run(ctx) {
        yield* ctx.recoverArchiveToAttach({
          match: { name: 'けはい' },
          target: { self: true },
          count: 1,
          optional: false,
        });
        if (effectiveBatonColorless(ctx.engine, ctx.opponent.center, 1 - ctx.playerIdx) >= 5) {
          ctx.draw(1);
        }
      },
    },
  },
  ai: { roleTags: ['disrupt', 'recycle', 'draw'], synergyWith: { names: ['水宮枢', 'けはい'] } },
};
