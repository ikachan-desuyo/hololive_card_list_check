/** マネちゃん (hSD01-017) サポート・スタッフ・LIMITED */
export default {
  number: 'hSD01-017',
  ai: {
    roleTags: ['draw', 'recycle'],
    keepValue: 70,
    discardCost: -45,
    supportValue({ engine, player }) {
      const useful = player.hand.filter((c) => c.kind === 'holomen' || engine.registry.get(c.number)?.support).length;
      return player.hand.length >= 4 && useful <= 2 ? 35 : 0;
    },
  },
  support: {
    canUse: (ctx) => ctx.player.hand.length >= 2,
    *run(ctx) {
      ctx.returnHandToDeck();
      ctx.shuffleDeck();
      ctx.draw(5);
    },
  },
};
