/** 姫森ルーナ (hBP03-014) 白・2nd */
export default {
  number: 'hBP03-014',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['姫森ルーナ', 'ルーナイト'] }, bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '姫森ルーナ') && player.archive.some((c) => engine._nameIs(c, 'ルーナイト')) ? 32 : 0), },
  bloomEffect: {
    name: 'ルーナについてくるのら～',
    *run(ctx) {
      if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '姫森ルーナ')) return;
      yield* ctx.recoverArchiveToAttach({
        match: { name: 'ルーナイト' },
        target: { name: '姫森ルーナ' },
        optional: true,
        title: '自分の〈姫森ルーナ〉に付ける〈ルーナイト〉を選択（任意）',
      });
    },
  },
  arts: {
    'お疲れ様なのらね': {
      dmgBonus(ctx) {
        return ctx.hasAttachment(ctx.sourceHolomem, { name: 'ルーナイト' }) ? 50 : 0;
      },
    },
  },
};
