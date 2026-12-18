/** holoAN (hSD14-010) サポート・スタッフ・LIMITED */
export default {
  number: 'hSD14-010',
  ai: {
    freePlay: true,
    roleTags: ['draw'],
    supportValue: ({ player }) => (player.deck.length > 0 ? 28 : 0),
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0,
    *run(ctx) { ctx.draw(3); },
  },
};
