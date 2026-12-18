/** 白上フブキ (hBP02-001) 推しホロメン・白 */
export default {
  number: 'hBP02-001',
  ai: { roleTags: ['search', 'finisher'] },
  oshiSkill: {
    name: 'マスコット創造',
    aiSkip(engine, ownerIdx) {
      return !engine.state.players[ownerIdx].deck.some((c) => c.kind === 'support' && c.supportType === 'マスコット');
    },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'マスコット' },
        title: 'デッキから手札に加えるマスコットを選択',
        skipLabel: '加えない',
      });
    },
  },
  onDamageDealtOshiSkills: [{
    cost: 2,
    sp: true,
    title: 'SP推しスキル「フブキングダム」: マスコット2枚につきサイコロを振り、奇数が出たら相手のライフ-1？（ホロパワー-2 / ゲームに1回）',
    canUse(engine, idx, info) {
      const sh = info.sourceHolomem;
      if (!sh || !engine._hasColor(sh, '白') || !(info.downed || []).length) return false;
      const mascots = engine._stageHolomems(engine.state.players[idx])
        .reduce((n, h) => n + h.attachments.filter((a) => a.supportType === 'マスコット').length, 0);
      return mascots >= 2;
    },
    *run(ctx) {
      const mascots = ctx.holomems('self')
        .reduce((n, e) => n + e.holomem.attachments.filter((a) => a.supportType === 'マスコット').length, 0);
      const rolls = Math.floor(mascots / 2);
      ctx.log(`SP推しスキル「フブキングダム」: マスコット${mascots}枚 → サイコロ${rolls}回`);
      let anyOdd = false;
      for (let i = 0; i < rolls; i++) {
        if ((yield* ctx.rollDice()) % 2 === 1) anyOdd = true;
      }
      if (anyOdd) {
        ctx.reduceOpponentLife(1);
        ctx.log('SP推しスキル「フブキングダム」: 奇数が出た → 相手のライフ-1');
      }
    },
  }],
};
