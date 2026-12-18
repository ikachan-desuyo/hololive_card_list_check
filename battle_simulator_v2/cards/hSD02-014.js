/** ぽよ余 (hSD02-014) サポート・マスコット */
export default {
  number: 'hSD02-014',
  attached: { hpPlus: () => 20 },
  triggers: {
    *onBloom(ctx) {
      if (!ctx.nameIs(ctx.sourceHolomem?.stack[0], '百鬼あやめ')) return;
      ctx.draw(1);
    },
  },
};
