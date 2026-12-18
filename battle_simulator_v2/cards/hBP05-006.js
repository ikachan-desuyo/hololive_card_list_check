/** ネリッサ・レイヴンクロフト (hBP05-006) 推しホロメン */
export default {
  number: 'hBP05-006',
  ai: { roleTags: ['finisher', 'ramp'], synergyWith: { names: ['ネリッサ・レイヴンクロフト'], tags: ['歌'] } },
  oshiSkill: {
    name: 'Liebesträume',
    canUse: () => true,
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return ![p.center, p.collab].filter(Boolean).some((h) => (h.stack[0].tags || []).includes('歌'));
    },
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { zone: ['center', 'collab'], tag: '歌' },
        select: 'all',
        kind: 'artsPlus',
        amount: 10,
        description: 'このターンの間、自分の#歌のセンター/コラボのアーツ+10',
      });
    },
  },
  spOshiSkill: {
    name: 'Shoot for the Moon',
    canUse: () => true,
    *run(ctx) {
      const me = ctx.playerIdx;
      ctx.engine.state.modifiers.push({
        kind: 'artCostReduce',
        ownerIdx: me,
        color: '無色',
        amount: 1,
        match: (h) => ctx.engine._nameIs(h.stack[0], 'ネリッサ・レイヴンクロフト'),
        description: 'このゲームの間、自分の〈ネリッサ・レイヴンクロフト〉全員のアーツ必要無色-1',
      });
      ctx.log('Shoot for the Moon: このゲームの間、自分の〈ネリッサ・レイヴンクロフト〉全員のアーツ必要無色-1');
    },
  },
};
