/** 姫森ルーナ Debut（hBP10-028） */
export default {
  number: 'hBP10-028',
  collabEffect: {
    name: 'これあげるのらね',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '姫森ルーナ')) return;
      yield* ctx.recoverArchiveToHand({
        match: { supportType: 'アイテム', nameIncludes: 'パソコン' },
        count: 1,
        optional: true,
      });
    },
  },
  arts: {
    '等価交換なのら～': {
      *run(ctx) {
        if (ctx.hasCards('archive', { supportType: 'アイテム', nameIncludes: 'パソコン' })) {
          ctx.draw(1);
        }
      },
    },
  },
  ai: { roleTags: ['recycle', 'draw'], synergyWith: { names: ['姫森ルーナ', 'ルーナイト'] }, collabValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '姫森ルーナ') && player.archive.some((c) => c.supportType === 'アイテム' && (c.name || '').includes('パソコン')) ? 26 : 0), },
};
