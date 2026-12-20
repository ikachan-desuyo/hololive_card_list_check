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
      const opp = engine.state.players[1 - ownerIdx];
      if (engine.state.firstPlayer === ownerIdx && p.turnCount === 1) return true;
      if ((opp.back || []).length === 0) return true;
      return ![p.center, p.collab].some((h) => h && !h.rested && (h.stack[0].tags || []).includes('Advent')
        && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
    },
    ai: {
      value({ engine, idx, player, opp }) {
        if (engine.state.firstPlayer === idx && player.turnCount === 1) return -10;
        if ((opp.back || []).length === 0) return -10;
        const ready = [player.center, player.collab].some((h) => h && !h.rested && (h.stack[0].tags || []).includes('Advent')
          && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
        return ready ? 42 : -10;
      },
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
