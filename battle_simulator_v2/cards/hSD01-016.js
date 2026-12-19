/** 春先のどか (hSD01-016) サポート・スタッフ・LIMITED */
export default {
  number: 'hSD01-016',
  ai: {
    freePlay: true,
    keepValue: 70,
    discardCost: -45,
    roleTags: ['draw'],
    supportValue: ({ player }) => 26 + Math.max(0, 6 - player.hand.length) * 4,
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0,
    *run(ctx) {
      ctx.draw(3);
    },
  },
};
