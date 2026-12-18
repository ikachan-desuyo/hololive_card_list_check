/** 獅白ぼたんのアケコン（ツール / hBP10-099） */
export default {
  number: 'hBP10-099',
  attached: {
    artsPlus: (holomem, eng) => (eng._nameIs(holomem.stack[0], '獅白ぼたん') ? 20 : 0),
    *onHostDown(ctx, info) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if (ctx.player.hand.length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        optional: true,
        title: '手札1枚をアーカイブして〈獅白ぼたんのアケコン〉を手札に戻しますか？',
      });
      if (!paid.paid) return;
      const att = ctx.sourceCard;
      const idx = info.holomem.attachments.indexOf(att);
      if (idx >= 0) {
        info.holomem.attachments.splice(idx, 1);
        ctx.addToHand(att, { reveal: false });
      }
    },
  },
  ai: { roleTags: ['comboPiece', 'recycle'], playValue: 65, synergyWith: { names: ['獅白ぼたん'] } },
};
