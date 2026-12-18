/** ドローイングストリーム (hBP06-089) サポート・イベント・LIMITED */
export default {
  number: 'hBP06-089',
  ai: { roleTags: ['ramp', 'recycle'], synergyWith: { tags: ['絵'] } },
  support: {
    canUse: (ctx) => (ctx.player.cheerDeck.length > 0 && ctx.findHolomems('self', { tag: '絵' }).length > 0)
      || ctx.hasCards('archive', { kind: 'holomen', tag: '絵' }),
    *run(ctx) {
      yield* ctx.searchCheerDeckAndSend({
        target: { tag: '絵' },
        count: 1,
        title: 'エールデッキから送るエールを選択',
      });
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', tag: '絵' },
        count: 1,
        title: '手札に戻す #絵 のホロメンを選択',
      });
    },
  },
};
