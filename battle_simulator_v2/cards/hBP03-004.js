/** FUWAMOCO (hBP03-004) 推しホロメン・青 */
function isMococo1st(e, engine) {
  return engine._nameIs(e.top, 'モココ・アビスガード') && engine._hasBloomLevel(e.holomem || e.top, '1st');
}

export default {
  number: 'hBP03-004',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['モココ・アビスガード'], tags: ['Advent'] } },
  oshiSkill: {
    name: 'モコちゃん！',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      if (!p.cheerDeck || p.cheerDeck.length === 0) return true;
      return !engine._stageHolomems(p).some((h) => isMococo1st({ holomem: h, top: h.stack[0] }, engine));
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => isMococo1st(e, ctx.engine),
        title: 'エールデッキの上から1枚を送る〈モココ・アビスガード〉(1st)を選択',
      });
      if (!entry) return;
      ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
  spOshiSkill: {
    name: 'BAU BAU!',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !engine._stageHolomems(p).some((h) => (h.stack[0].tags || []).includes('Advent'));
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.hasTag(e.top, 'Advent'),
        title: 'このターン アーツが相手のバックも対象にできる #Adventホロメンを選択',
      });
      if (!entry) return;
      const chosen = entry.holomem;
      ctx.addTurnModifier({
        kind: 'artTargetAnyBack',
        ownerIdx: ctx.playerIdx,
        match: (h) => h === chosen,
        description: `このターン、${chosen.stack[0].name} のアーツは相手のバックホロメンも対象にできる`,
      });
    },
  },
};
