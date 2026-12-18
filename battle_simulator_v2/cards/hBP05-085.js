/** みこだにぇー (hBP05-085) サポート・マスコット */
export default {
  number: 'hBP05-085',
  ai: { roleTags: ['wall', 'disrupt'], synergyWith: { names: ['さくらみこ'] } },
  attached: { hpPlus: () => 10 },
  triggers: {
    *onDown(ctx) {
      if (!ctx.sourceHolomem || !ctx.nameIs(ctx.sourceHolomem.stack[0], 'さくらみこ')) return;
      if (ctx.state.turnPlayer === ctx.playerIdx || ctx.opponent.hand.length === 0) return;
      const opp = ctx.opponent;
      const oppIdx = 1 - ctx.playerIdx;
      const picked = yield {
        kind: 'chooseCard',
        player: oppIdx,
        title: 'みこだにぇー: アーカイブする手札を1枚選択',
        buildOptions: () => opp.hand.map((c, i) => ({ id: `card_${i}`, label: c.name, card: c, value: c })),
      };
      if (!picked) return;
      const i = opp.hand.indexOf(picked);
      if (i !== -1) {
        opp.hand.splice(i, 1);
        opp.archive.push(picked);
        if (picked.kind === 'support') ctx.engine._enqueueSupportArchived?.(oppIdx, picked);
        ctx.log(`${opp.name}: 手札の ${picked.name} をアーカイブ`);
      }
    },
  },
};
