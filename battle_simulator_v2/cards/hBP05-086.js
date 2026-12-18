/** Cilus (hBP05-086) サポート・マスコット */
export default {
  number: 'hBP05-086',
  ai: { roleTags: ['wall', 'draw'], synergyWith: { names: ['こぼ・かなえる'] } },
  attached: { hpPlus: () => 20 },
  triggers: {
    *onAnyDown(ctx) {
      if (!ctx.sourceCard || !ctx.sourceHolomem || !ctx.nameIs(ctx.sourceHolomem.stack[0], 'こぼ・かなえる')) return;
      if (!ctx.inSourceZone('center')) return;
      if (ctx.downedInfo?.ownerIdx === ctx.playerIdx || ctx.downedInfo?.zone !== 'back') return;
      const KEY = `hBP05-086:draw:${ctx.sourceCard?.uid ?? ctx.sourceCard?.id ?? 'default'}`;
      if (ctx.oncePerTurnUsed(KEY)) return;
      ctx.markOncePerTurn(KEY);
      ctx.draw(1);
    },
  },
};
