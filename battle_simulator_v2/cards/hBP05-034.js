/** 尾丸ポルカ (hBP05-034) 赤・2nd */
export default {
  number: 'hBP05-034',
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['尾丸ポルカ', '座員'] } },
  bloomEffect: {
    name: 'おまたせ～！',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      let discarded = 0;
      while (ctx.player.hand.length > 0) {
        const card = yield ctx.chooseCard({
          cards: [...ctx.player.hand],
          title: `アーカイブする手札を選択（${discarded}枚アーカイブ済み・任意）`,
          optional: true,
          skipLabel: 'これ以上アーカイブしない',
          intent: 'discard',
        });
        if (!card) break;
        yield* ctx.archiveHandCard(card);
        discarded++;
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
