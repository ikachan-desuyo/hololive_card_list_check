/** しょこら (hSD04-014) サポート・マスコット */
export default {
  number: 'hSD04-014',
  attached: { hpPlus: () => 20 },
  triggers: {
    *onBloom(ctx) {
      const host = ctx.sourceHolomem;
      if (!ctx.nameIs(host?.stack[0], '癒月ちょこ')) return;
      ctx.heal(host, 20);
    },
  },
};
