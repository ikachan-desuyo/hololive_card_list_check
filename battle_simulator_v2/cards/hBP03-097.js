/** リコーダー (hBP03-097) サポート・ツール */
export default {
  number: 'hBP03-097',
  ai: { roleTags: ['draw'], synergyWith: { names: ['音乃瀬奏'] } },
  attached: {
    artsPlus() { return 10; },
  },
  triggers: {
    *onOpponentDown(ctx) {
      const host = ctx.sourceHolomem;
      if (!host?.stack?.[0] || !ctx.nameIs(host.stack[0], '音乃瀬奏')) return;
      if (!ctx.isBloomLevel(host, '1st') && !ctx.isBloomLevel(host, '2nd')) return;
      ctx.draw(1);
    },
  },
};
