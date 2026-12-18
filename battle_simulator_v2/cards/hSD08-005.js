/** 姫森ルーナ (hSD08-005) 白・Debut・HP90 */
export default {
  number: 'hSD08-005',
  triggers: {
    *onAnyDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if (!ctx.inSourceZone('collab')) return;
      if (ctx.downedInfo?.ownerIdx !== ctx.playerIdx) return;
      if (ctx.player.life.length > ctx.opponent.life.length) return;
      yield* ctx.recoverArchiveToHand({
        match: { supportType: 'アイテム', nameIncludes: 'パソコン' },
        count: 1, optional: true,
        title: '手札に戻す「パソコン」アイテムを選択（任意）',
      });
    },
  },
};
