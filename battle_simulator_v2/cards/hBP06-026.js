/** 風真いろは (hBP06-026) 緑・1st・Buzz */
export default {
  number: 'hBP06-026',
  ai: { roleTags: ['ramp'] },
  triggers: {
    *onCollab(ctx) {
      if (!ctx.inSourceZone('center') || ctx.player.hand.length < 5 || !ctx.player.collab || ctx.player.cheerDeck.length === 0) return;
      if (yield ctx.confirm('エールデッキの上から1枚をコラボホロメンに送りますか？')) {
        ctx.sendCheerFromCheerDeckTop(ctx.player.collab);
      }
    },
  },
};
