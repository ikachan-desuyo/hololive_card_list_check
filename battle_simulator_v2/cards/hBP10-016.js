/** 兎田ぺこら Buzz 1st（hBP10-016） */
export default {
  number: 'hBP10-016',
  // ギフト: こーうん！ ([センターポジション限定] 他の〈兎田ぺこら〉全員が受けるアーツ-20)
  auraDamageDelta(src, target, _zone, eng, kind) {
    if (src === target || kind !== 'arts') return 0;
    if (eng._zoneOf(src) !== 'center') return 0;
    return eng._nameIs(target.stack[0], '兎田ぺこら') ? -20 : 0;
  },
  arts: {
    'あわよくばもっていく': {
      *run(ctx) {
        yield* ctx.lookTopDeckAndPick({
          count: 4,
          pick: 1,
          upTo: true,
          match: { kind: 'holomen', name: '兎田ぺこら' },
          dest: 'hand',
          rest: 'bottom',
          orderRest: true,
        });
      },
    },
  },
  ai: { roleTags: ['wall', 'search'], synergyWith: { names: ['兎田ぺこら'] } },
};
