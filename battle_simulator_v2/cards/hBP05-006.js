/** ネリッサ・レイヴンクロフト (hBP05-006) 推しホロメン */
export default {
  number: 'hBP05-006',
  ai: { roleTags: ['finisher', 'ramp'], synergyWith: { names: ['ネリッサ・レイヴンクロフト'], tags: ['歌'] } },
  oshiSkill: {
    name: 'Liebesträume',
    canUse: () => true,
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      if (engine.state.firstPlayer === ownerIdx && p.turnCount === 1) return true;
      return ![p.center, p.collab].filter(Boolean).some((h) => !h.rested && (h.stack[0].tags || []).includes('歌'));
    },
    ai: {
      value({ engine, idx, opp, player }) {
        // SP「Shoot for the Moon」[HP-4] 未消費かつ HP<5 の間は +10 を温存（即KOに届く時のみ許可）
        if (!player.usedSpOshiSkillThisGame && player.holoPower.length < 5) {
          const myIdx = idx ?? engine.state.players.indexOf(player);
          const oppCenter = opp?.center;
          const rem = oppCenter ? engine.effectiveHp(oppCenter) - oppCenter.damage : Infinity;
          const fronts = [player.center, player.collab].filter((h) => h && !h.rested && (h.stack[0].tags || []).includes('歌'));
          const dmgNow = fronts.reduce((s, h) => s + Math.max(0, ...(h.stack[0].arts || []).filter((a) => engine._canPayCheers(h.cheers, a.cost)).map((a) => engine._artEffectiveDamage(h, a, myIdx, oppCenter?.stack?.[0]?.color))), 0);
          if (oppCenter && dmgNow < rem && dmgNow + fronts.length * 10 >= rem) return 45;
          return -10;
        }
        return 20;
      },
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
    aiSkip: (engine, idx) => !engine._stageHolomems(engine.state.players[idx]).some((h) => engine._nameIs(h.stack[0], 'ネリッサ・レイヴンクロフト')),
    ai: { value: 95 },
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
