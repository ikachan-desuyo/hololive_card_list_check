/** 尾丸ポルカ (hBP05-034) 赤・2nd */
export default {
  number: 'hBP05-034',
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['尾丸ポルカ', '座員'] }, bloomValue: ({ player, holomem }) => (player.center === holomem && player.hand.length > 0 ? 26 : 0), },
  bloomEffect: {
    name: 'おまたせ～！',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      if (ctx.player.hand.length === 0) return;
      const toArchive = yield ctx.chooseCards({
        cards: [...ctx.player.hand],
        min: 0,
        max: ctx.player.hand.length,
        title: 'アーカイブする手札を選択（好きな枚数・任意）',
        intent: 'discard',
      });
      if (!toArchive || toArchive.length === 0) return;
      let discarded = 0;
      for (const card of toArchive) {
        if (!ctx.player.hand.includes(card)) continue;
        yield* ctx.archiveHandCard(card);
        if (!ctx.player.hand.includes(card)) discarded++;
      }
      if (discarded > 0) {
        yield* ctx.recoverArchiveToHand({
          match: { name: '座員' },
          count: discarded,
          optional: false,
          title: '手札に戻す〈座員〉を選択',
        });
      }
    },
  },
  arts: {
    'Are you ready？': {
      dmgBonus: (ctx) => ctx.nameIs(ctx.player.oshi, '尾丸ポルカ') ? Math.floor(ctx.player.archive.length / 10) * 30 : 0,
    },
  },
};
