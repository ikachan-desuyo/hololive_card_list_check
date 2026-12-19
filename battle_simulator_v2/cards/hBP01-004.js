/** 兎田ぺこら (hBP01-004) 推しホロメン・緑 */
export default {
  number: 'hBP01-004',
  ai: { roleTags: ['ramp', 'comboPiece'] },
  onDownOshiSkill: {
    cost: 2,
    title: '推しスキル「野兎たち～」: ダウンしたホロメンの緑エールを他のホロメンに付け替えますか？',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      return engine.state.turnPlayer !== ownerIdx
        && p.usedOshiSkillThisTurn < engine._oshiSkillCap(ownerIdx)
        && p.holoPower.length >= 2
        && downedHolomem.cheers.some((c) => engine.effects.cheerEffectiveColors(downedHolomem, c, ownerIdx).has('緑'))
        && engine._stageHolomems(p).some((x) => x !== downedHolomem);
    },
    *run(ctx) {
      const downed = ctx.downedHolomem;
      if (!downed) return;
      const greens = downed.cheers.filter((c) => ctx.cheerEffectiveColors(downed, c).has('緑'));
      for (const cheer of [...greens]) {
        if (ctx.holomems('self', (e) => e.holomem !== downed).length === 0) break;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => e.holomem !== downed,
          title: `緑エール ${cheer.name} を付け替える自分のホロメンを選択`,
          intent: 'cheerTarget',
        });
        if (!entry) break;
        ctx.moveCheer(cheer, downed, entry.holomem);
      }
    },
  },
  spOshiSkill: {
    name: '幸運兎',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      return !((p) => [...p.hand, ...[p.center, p.collab, ...(p.back || [])].filter(Boolean).map((h) => h.stack[0])].some((c) => /サイコロ/.test(JSON.stringify(c?.keywords || '') + (c?.supportText || '') + (c?.arts || []).map((a) => a.text || '').join(''))))(p);
    },
    *run(ctx) {
      ctx.addTurnModifier({
        kind: 'diceFixed',
        value: 6,
        ownerIdx: ctx.playerIdx,
        description: 'このターンの間、自分のサイコロの目をすべて6として扱う',
      });
    },
  },
};
