/** ことり (hBP01-121) サポート・マスコット */
const BLOOM_RANK = { Debut: 0, '1st': 1, '2nd': 2, Spot: 0 };

export default {
  number: 'hBP01-121',
  ai: { synergyWith: { names: ['小鳥遊キアラ'] } },
  attached: {
    damageDelta(holomem, zone) {
      return zone === 'center' || zone === 'collab' ? -10 : 0;
    },
  },
  triggers: {
    *onBloom(ctx) {
      const h = ctx.sourceHolomem;
      if (!h?.stack?.[0] || !ctx.nameIs(h.stack[0], '小鳥遊キアラ') || h.stack.length < 2) return;
      const now = BLOOM_RANK[h.stack[0].bloomLevel] ?? 0;
      const prev = BLOOM_RANK[h.stack[1].bloomLevel] ?? 0;
      if (now > prev) ctx.draw(1);
    },
  },
};
