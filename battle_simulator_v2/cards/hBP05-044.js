/** 猫又おかゆ (hBP05-044) 青・1st */
export default {
  number: 'hBP05-044',
  ai: { roleTags: ['removal'], bloomValue: ({ engine, idx }) => (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP05-044:お弁当タイム' && m.ownerIdx === idx) ? 0 : 28), },
  bloomEffect: {
    name: 'お弁当タイム…？',
    *run(ctx) {
      const KEY = 'hBP05-044:お弁当タイム';
      if (ctx.oncePerTurnUsed(KEY)) return;
      ctx.markOncePerTurn(KEY);
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 10, select: 'unique' });
      yield* ctx.dealSpecialDamageTo({
        target: { zone: 'back' },
        side: 'opp',
        amount: 10,
        title: '特殊ダメージ10を与える相手のバックホロメンを選択',
      });
    },
  },
  arts: {
    'ドンストップゲーミング！': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 10 });
      },
    },
  },
};
