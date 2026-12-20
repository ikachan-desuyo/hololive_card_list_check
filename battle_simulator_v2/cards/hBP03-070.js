/** 角巻わため (hBP03-070) 黄・1st */
export default {
  number: 'hBP03-070',
  ai: { roleTags: ['search', 'ramp'], synergyWith: { names: ['角巻わため'] }, bloomValue: ({ engine, player }) => (engine._stageCount(player) <= 5 && player.deck.length > 0 ? 38 : 0), },
  bloomEffect: {
    name: 'めいっぱい歌って踊ります！',
    *run(ctx) {
      if (ctx.engine._stageCount(ctx.player) > 5) return;
      yield* ctx.searchDeckToStage({
        match: { name: '角巻わため', level: 'Debut' },
        count: 1,
        triggerEnter: true,
        title: 'ステージに出すDebutの〈角巻わため〉を選択（任意）',
      });
    },
  },
  arts: {
    '最後まで見ててね、わためいと！': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => e.pos.zone === 'back' && ctx.nameIs(e.top, '角巻わため'),
          title: 'エールを送るバックの〈角巻わため〉を選択',
        });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
