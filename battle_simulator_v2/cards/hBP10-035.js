/** アキ・ローゼンタール 1st（hBP10-035） */
export default {
  number: 'hBP10-035',
  bloomEffect: {
    name: 'もっと心のくすぐったい部分から仲良くなりたいな',
    *run(ctx) {
      if (ctx.engine._stageCount(ctx.player) > 3) return;
      yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', tag: '1期生', level: 'Debut' },
        count: 1,
      });
    },
  },
  arts: {
    'めげない！しょげない！諦めない！': {
      *run(ctx) {
        if (ctx.player.hand.length > 0) {
          yield* ctx.payCost({ type: 'hand', count: 1, ability: true });
        }
        ctx.draw(1);
      },
    },
  },
  ai: { roleTags: ['search', 'draw'], synergyWith: { names: ['アキ・ローゼンタール'], tags: ['1期生'] }, bloomValue: ({ engine, player }) => (engine._stageCount(player) <= 3 && player.deck.length > 0 ? 36 : 0), },
};
