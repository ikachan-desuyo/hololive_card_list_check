/** ホソイヌ (hBP03-103) サポート・マスコット */
export default {
  number: 'hBP03-103',
  ai: {
    roleTags: ['recycle'],
    synergyWith: { names: ['戌神ころね'] },
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].holoPower.length >= 2 ? 6 : -5),
  },
  attached: { artsPlus() { return 10; } },
  triggers: {
    *onDown(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0] || !ctx.nameIs(ctx.sourceHolomem.stack[0], '戌神ころね')) return;
      const paid = yield* ctx.payCost({
        type: 'holoPower',
        count: 1,
        optional: true,
        title: 'ホロパワー1枚をアーカイブして「ホソイヌ」を手札に戻しますか？',
      });
      if (!paid.paid) return;
      const attachments = ctx.sourceHolomem.attachments;
      const i = attachments.indexOf(ctx.sourceCard);
      if (i !== -1) attachments.splice(i, 1);
      ctx.addToHand(ctx.sourceCard, { reveal: false });
    },
  },
};
