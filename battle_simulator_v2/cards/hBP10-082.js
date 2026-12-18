/** 虎金妃笑虎 Debut（hBP10-082） */
export default {
  number: 'hBP10-082',
  collabEffect: {
    name: '虎と繋がりたい',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '虎金妃笑虎')) return;
      const paid = yield* ctx.payCost({
        type: 'cheerDeckTop',
        count: 1,
        optional: true,
        title: 'エールデッキの上から1枚をアーカイブして1枚引きますか？',
      });
      if (paid.paid) ctx.draw(1);
    },
  },
  ai: { roleTags: ['draw'], synergyWith: { names: ['虎金妃笑虎'], tags: ['FLOW', 'GLOW'] } },
};
