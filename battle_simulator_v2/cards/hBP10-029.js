/** 姫森ルーナ 1st（hBP10-029） */
export default {
  number: 'hBP10-029',
  bloomEffect: {
    name: '姫を守る騎士たち',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'attachment',
        match: { name: 'ルーナイト' },
        count: 1,
        optional: true,
        title: 'アーカイブする〈ルーナイト〉を選択',
      });
      if (paid.paid) {
        yield* ctx.searchDeckToHand({
          match: { supportType: 'アイテム', nameIncludes: 'パソコン' },
          count: 1,
        });
      }
    },
  },
  arts: {
    'うむ、くるしゅうないぞ！': {
      *run(ctx) {
        const hasFan = ctx.holomems('self').some((e) => ctx.hasAttachment(e.holomem, { supportType: 'ファン' }));
        if (!hasFan || ctx.player.cheerDeck.length === 0) return;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          title: 'エールを送るホロメンを選択',
        });
        if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
      },
    },
  },
  ai: { roleTags: ['search', 'ramp'], synergyWith: { names: ['姫森ルーナ', 'ルーナイト'] } },
};
