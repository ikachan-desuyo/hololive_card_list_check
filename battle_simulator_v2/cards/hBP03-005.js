/** 常闇トワ (hBP03-005) 推しホロメン・紫 */
export default {
  number: 'hBP03-005',
  ai: { roleTags: ['disrupt'], synergyWith: { names: ['常闇トワ'], tags: ['歌'] } },
  oshiSkill: {
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (engine.state.firstPlayer === idx && p.turnCount === 1) return true;
      return ![p.center, p.collab].some((h) => h && !h.rested && (h.stack[0].tags || []).includes('歌') && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
    },
    *run(ctx) {
      // 2026-03-13 裁定: 解決時点でセンター/コラボにいた #歌 ホロメン個体に固定
      const targets = ctx.holomems('self', (e) =>
        (e.pos.zone === 'center' || e.pos.zone === 'collab') && ctx.hasTag(e.top, '歌'),
      ).map((e) => e.holomem);
      if (targets.length === 0) return;
      const targetUids = targets.map((h) => h.uid).filter((u) => u != null);
      ctx.addTurnModifier({
        kind: 'artsPlus',
        amount: 20,
        ownerIdx: ctx.playerIdx,
        ...(targetUids.length === targets.length ? { targetUids } : {}),
        match: (h) => targets.includes(h),
        description: 'このターン、#歌 のセンター/コラボホロメンのアーツ+20',
      });
    },
  },
  onDownOshiSkill: {
    sp: true,
    cost: 2,
    title: 'SP推しスキル「悪魔的所業」: 相手のセンター/コラボのエール2枚ずつをエールデッキの下に戻しますか？',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      return engine.state.turnPlayer !== ownerIdx
        && !p.usedSpOshiSkillThisGame
        && p.holoPower.length >= 2
        && engine._nameIs(downedHolomem.stack[0], '常闇トワ');
    },
    *run(ctx) {
      const opp = ctx.opponent;
      const targets = ctx.holomems('opponent', { zone: ['center', 'collab'] });
      const chosen = [];
      for (const t of targets) {
        const pickCount = Math.min(2, t.holomem.cheers.length);
        if (pickCount === 0) continue;
        const picked = t.holomem.cheers.length <= pickCount
          ? [...t.holomem.cheers]
          : yield ctx.chooseCards({
            cards: [...t.holomem.cheers],
            count: pickCount,
            title: `${t.top.name} から戻すエールを選択（${pickCount}枚）`,
            intent: 'cheerSource',
            cheerSourcePos: t.holomem.cheers.map(() => t.pos),
            side: 'opp',
          });
        for (const cheer of picked || []) {
          chosen.push({ cheer, holomem: t.holomem });
        }
      }
      if (chosen.length === 0) return;
      const ordered = yield* ctx.orderCardsFlow(chosen.map((x) => x.cheer), 'エールデッキの下に戻す順番');
      for (const cheer of ordered) {
        const owner = chosen.find((x) => x.cheer === cheer).holomem;
        const idx = owner.cheers.indexOf(cheer);
        if (idx !== -1) owner.cheers.splice(idx, 1);
        opp.cheerDeck.push(cheer);
      }
      ctx.log(`SP推しスキル「悪魔的所業」: 相手のエール${ordered.length}枚をエールデッキの下に戻した`);
    },
  },
};
