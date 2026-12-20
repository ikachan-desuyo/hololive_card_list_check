/**
 * 大神ミオ (hBP09-034) Buzzホロメン・緑・1st (HP: 240)
 * コラボエフェクト「ミオしゃの行く道」:
 *   自分のアーカイブの[マスコットとファン]合計2枚を好きな順でデッキの上に戻せる：
 *   自分のホロメン1人のHP100回復。
 */
export default {
  number: 'hBP09-034',

  collabEffect: {
    name: 'ミオしゃの行く道',
    *run(ctx) {
      if (ctx.countCards('archive', { supportType: ['マスコット', 'ファン'] }) < 2) return;
      const ok = yield ctx.confirm('アーカイブのマスコット/ファン合計2枚をデッキの上に戻してHP100回復しますか？', '戻す', '戻さない');
      if (!ok) return;
      const returned = yield* ctx.returnCardsToDeck({
        from: 'archive',
        match: { supportType: ['マスコット', 'ファン'] },
        count: 2,
        dest: 'top',
        order: true,
        optional: false,
        title: 'デッキの上に戻すマスコット/ファンを選択',
      });
      if (returned.length === 2) {
        yield* ctx.healHolomems({
          amount: 100,
          count: 1,
          title: 'HP100回復するホロメンを選択',
        });
      }
    },
  },

  ai: {
    roleTags: ['recycle', 'wall'],
    synergyWith: { names: ['大神ミオ'], tags: ['ゲーマーズ'] },
    confirmValue: ({ player }) => (player.center?.damage >= 50 ? 2 : -1),
    collabValue: ({ engine, player }) => (player.archive.filter((c) => c.supportType === 'マスコット' || c.supportType === 'ファン').length >= 2 && engine._stageHolomems(player).some((h) => (h.damage || 0) > 0) ? 26 : 0),
  },
};
