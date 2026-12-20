/** WHAT'S UP!!!!! KEEEEEP GROWING!!!!! (hSD10-011) サポート・イベント・LIMITED */
export default {
  number: 'hSD10-011',
  ai: {
    roleTags: ['ramp'],
    supportValue({ engine, player }) {
      if (!player.archive.some((c) => c.kind === 'cheer')) return 0;
      return player.center || player.collab ? 28 : 0;
    },
  },
  support: {
    canUse(ctx) {
      const stage = ctx.holomems('self');
      return stage.length > 0
        && stage.every((e) => ctx.hasTag(e.top, 'FLOW') && ctx.hasTag(e.top, 'GLOW'))
        && ctx.hasCards('archive', { kind: 'cheer' })
        && !!(ctx.player.center || ctx.player.collab);
    },
    *run(ctx) {
      const sentCount = new Map();
      const targets = [ctx.player.center, ctx.player.collab].filter(Boolean);
      const cheers = ctx.player.archive.filter((c) => c.kind === 'cheer');
      const maxCount = Math.min(3, targets.length * 2, cheers.length);
      if (maxCount <= 0) return;
      const targetPositions = [
        ...(ctx.player.center ? [{ zone: 'center', index: 0 }] : []),
        ...(ctx.player.collab ? [{ zone: 'collab', index: 0 }] : []),
      ];
      const picked = yield ctx.chooseCards({
        cards: cheers,
        count: maxCount,
        title: `アーカイブから送るエールを選択（${maxCount}枚）`,
        intent: 'cheerPick',
        ...(targetPositions.length === 1 ? { cheerDestPos: targetPositions[0] } : {}),
        cheerTargetPositions: targetPositions,
      });
      if (!picked || picked.length === 0) return;
      for (let i = 0; i < picked.length; i++) {
        const cheer = picked[i];
        const dests = targets.filter((h) => (sentCount.get(h) || 0) < 2);
        if (dests.length === 0) break;
        const dest = dests.length === 1
          ? { holomem: dests[0] }
          : yield ctx.chooseHolomem({
            side: 'self',
            filter: { only: dests },
            title: `${cheer.name} を送るホロメンを選択（センター/コラボ・1人2枚まで・${i + 1}/${picked.length}）`,
          });
        if (!dest) break;
        ctx.removeFromArchive(cheer);
        ctx.attachCheer(cheer, dest.holomem);
        sentCount.set(dest.holomem, (sentCount.get(dest.holomem) || 0) + 1);
      }
    },
  },
};
