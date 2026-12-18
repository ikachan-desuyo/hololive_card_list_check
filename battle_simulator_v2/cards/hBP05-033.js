/** 尾丸ポルカ (hBP05-033) 赤・1st */
export default {
  number: 'hBP05-033',
  ai: { roleTags: ['comboPiece', 'finisher'], synergyWith: { names: ['座員'] } },
  arts: {
    'すごいね、桜！': {
      *run(ctx) {
        yield* ctx.rollDiceFlow({
          count: 1,
          optional: true,
          title: 'サイコロを振りますか？',
          branches: [{
            test: (v) => v > 0,
            *run(c, v) {
              yield* c.revealTopDeckAndProcess({ count: v, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
            },
          }],
        });
        if (ctx.player.archive.length >= 10) ctx.addArtBonus(10, 'アーカイブ10枚以上');
      },
    },
    '来年も君と見に来たいな': {
      dmgBonus: (ctx) => (ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, '座員')).length * 10,
    },
  },
};
