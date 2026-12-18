/** 鈴鳴つづり 2nd（hBP10-078） */
export default {
  number: 'hBP10-078',
  // ギフト: 暗躍する運び屋 ([センターポジション限定] 相手ターンで自エール数<相手ならアーツ-20)
  auraDamageDelta(src, target, _zone, eng, kind) {
    if (src !== target || kind !== 'arts' || eng._zoneOf(src) !== 'center') return 0;
    const ownerIdx = eng.state.players.findIndex((p) => eng._stageHolomems(p).includes(src));
    if (ownerIdx < 0 || eng.state.turnPlayer === ownerIdx) return 0;
    const myC = eng._stageHolomems(eng.state.players[ownerIdx])
      .reduce((s, h) => s + eng._cheerCountValue(h, ownerIdx), 0);
    const opC = eng._stageHolomems(eng.state.players[1 - ownerIdx])
      .reduce((s, h) => s + eng._cheerCountValue(h, 1 - ownerIdx), 0);
    return myC < opC ? -20 : 0;
  },
  arts: {
    '「よしよし」担当': {
      dmgBonus(ctx) {
        const oppIdx = 1 - ctx.playerIdx;
        const oppC = ctx.holomems('opp')
          .reduce((s, e) => s + ctx.engine._cheerCountValue(e.holomem, oppIdx), 0);
        return oppC >= 7 ? 80 : (oppC >= 5 ? 50 : 0);
      },
    },
  },
  ai: { roleTags: ['wall', 'finisher'], synergyWith: { names: ['鈴鳴つづり'], tags: ['アソビ★まわり隊！'] } },
};
