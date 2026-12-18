/** 姫森ルーナ (hBP03-001) 推しホロメン・白 */
export default {
  number: 'hBP03-001',
  ai: { roleTags: ['search'], synergyWith: { names: ['姫森ルーナ', 'ルーナイト'] } },
  oshiSkill: {
    name: 'パソコンならわかるのら',
    aiSkip(engine, ownerIdx) {
      return !engine.state.players[ownerIdx].deck.some((c) =>
        c.kind === 'support' && c.supportType === 'アイテム' && (c.name || '').includes('パソコン'));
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
      return !engine.state.players[ownerIdx].deck.some((c) => engine._nameIs(c, 'ルーナイト'));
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
