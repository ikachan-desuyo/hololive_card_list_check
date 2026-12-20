/** 古石ビジュー (hBP04-066) 紫・2nd */
export default {
  number: 'hBP04-066',
  ai: { roleTags: ['draw', 'finisher'], bloomValue: ({ engine, idx, player }) => (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP04-066:感情結晶体' && m.ownerIdx === idx) || player.hand.length === 0 ? 0 : 24), },
  bloomEffect: {
    name: '『感情結晶体』',
    *run(ctx) {
      const KEY = 'hBP04-066:感情結晶体';
      if (ctx.oncePerTurnUsed(KEY) || ctx.player.hand.length === 0) return;
      const n = ctx.player.hand.length;
      if (!(yield ctx.confirm(`手札${n}枚をすべてアーカイブして${n}枚引きますか？`))) return;
      ctx.markOncePerTurn(KEY);
      let archived = 0;
      for (const card of [...ctx.player.hand]) {
        yield* ctx.archiveHandCard(card);
        if (!ctx.player.hand.includes(card)) archived += 1;
      }
      if (archived > 0) ctx.draw(archived);
    },
  },
  arts: {
    'この輝きが、伝わればいいな': {
      dmgBonus: (ctx) => ctx.countCards('archive', { kind: 'cheer' }, 'opp') * 10,
    },
  },
};
