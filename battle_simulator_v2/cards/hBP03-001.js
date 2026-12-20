/** 姫森ルーナ (hBP03-001) 推しホロメン・白 */
export default {
  number: 'hBP03-001',
  ai: { roleTags: ['search'], synergyWith: { names: ['姫森ルーナ', 'ルーナイト'] } },
  oshiSkill: {
    name: 'パソコンならわかるのら',
    aiSkip(engine, ownerIdx) {
      return engine.state.players[ownerIdx].deck.length === 0;
    },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'アイテム', nameIncludes: 'パソコン' },
        title: 'デッキからカード名に「パソコン」を含むアイテム1枚を公開し手札に加える',
      });
    },
  },
  spOshiSkill: {
    name: 'ルーナイト集合',
    canUse(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !!p.center && engine._nameIs(p.center.stack[0], '姫森ルーナ');
    },
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return p.deck.length === 0 || !engine._stageHolomems(p).some((h) => engine._nameIs(h.stack[0], '姫森ルーナ'));
    },
    ai: {
      value({ engine, player }) {
        if (player.deck.length === 0 || !engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '姫森ルーナ'))) return -10;
        return 38;
      },
    },
    *run(ctx) {
      if (ctx.holomems('self', { name: '姫森ルーナ' }).length === 0) {
        ctx.shuffleDeck();
        return;
      }
      yield* ctx.searchDeckToAttach({
        match: { name: 'ルーナイト' },
        target: { name: '姫森ルーナ' },
        count: 4,
        triggerAttach: false,
        title: 'デッキから〈ルーナイト〉を公開して付ける（任意）',
        skipLabel: 'これ以上付けない',
      });
    },
  },
};
