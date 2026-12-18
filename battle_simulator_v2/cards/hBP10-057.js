/** 水宮枢 Buzz 1st（hBP10-057） */
function effectiveBatonColorless(eng, holomem, ownerIdx) {
  if (!holomem) return 0;
  const base = (holomem.stack[0]?.batonTouch || []).filter((c) => c === '無色').length;
  const red = eng.effects?.batonCostReduction?.(holomem, ownerIdx)?.['無色'] || 0;
  return Math.max(0, base - red);
}

export default {
  number: 'hBP10-057',
  // ギフト: 重き愛を背負え！ ([センターポジション限定] 相手センターのバトン無色3以上なら、相手センターのアーツ必要無色+1)
  oppArtsCostDelta(src, target, eng) {
    if (eng._zoneOf(src) !== 'center') return [];
    const oppIdx = eng.state.players.findIndex((p) => p.center === target);
    if (oppIdx < 0) return [];
    return effectiveBatonColorless(eng, target, oppIdx) >= 3 ? [{ color: '無色', amount: -1 }] : [];
  },
  arts: {
    'SNSに載せるからみんな集合！': {
      *run(ctx) {
        yield* ctx.lookTopDeckAndPick({
          count: 3,
          pick: 1,
          upTo: true,
          match: { kind: 'holomen', allTags: ['FLOW', 'GLOW'] },
          dest: 'hand',
          rest: 'bottom',
          orderRest: true,
        });
      },
    },
  },
  ai: { roleTags: ['disrupt', 'search'], synergyWith: { names: ['水宮枢'], tags: ['FLOW', 'GLOW'] } },
};
