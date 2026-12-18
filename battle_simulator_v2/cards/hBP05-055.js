/** 癒月ちょこ (hBP05-055) 紫・1st */
export default {
  number: 'hBP05-055',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['癒月ちょこ'] } },
  triggers: {
    *onOpponentPerformanceEnd(ctx) {
      if (!ctx.inSourceZone('center') || ctx.sourceHolomem.damage > 0 || ctx.player.cheerDeck.length === 0) return;
      const targets = ctx.findHolomems('self', { name: '癒月ちょこ' });
      if (targets.length === 0) return;
      if (!(yield ctx.confirm('エールデッキの上から1枚を〈癒月ちょこ〉に送りますか？'))) return;
      const target = targets.length === 1
        ? targets[0]
        : yield ctx.chooseHolomem({
          side: 'self',
          filter: { name: '癒月ちょこ' },
          title: 'エールを送る〈癒月ちょこ〉を選択',
        });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
};
