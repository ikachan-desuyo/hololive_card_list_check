/** 姫森ルーナ (hBP06-029) 緑・1st */
export default {
  number: 'hBP06-029',
  ai: { roleTags: ['ramp'] },
  arts: {
    '祝祭': {
      *run(ctx) {
        if (ctx.findHolomems('self', { hasAttachment: { supportType: 'ファン' } }).length === 0) return;
        if (ctx.player.cheerDeck.length === 0 || !ctx.sourceHolomem) return;
        if (yield ctx.confirm('エールデッキの上から1枚をこのホロメンに送りますか？')) {
          ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem);
        }
      },
    },
  },
};
