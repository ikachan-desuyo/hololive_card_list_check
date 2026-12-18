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
      for (let i = 0; i < 3; i++) {
        const cheers = ctx.player.archive.filter((c) => c.kind === 'cheer');
        const dests = targets.filter((h) => (sentCount.get(h) || 0) < 2);
        if (cheers.length === 0 || dests.length === 0) break;
        const cheer = yield ctx.chooseCard({ cards: cheers, title: `アーカイブから送るエールを選択（残り${3 - i}枚）` });
        if (!cheer) break;
        const dest = yield ctx.chooseHolomem({
          side: 'self',
          filter: { only: dests },
          title: 'エールを送るホロメンを選択（センター/コラボ・1人2枚まで）',
        });
        if (!dest) break;
        ctx.removeFromArchive(cheer);
        ctx.attachCheer(cheer, dest.holomem);
        sentCount.set(dest.holomem, (sentCount.get(dest.holomem) || 0) + 1);
      }
    },
  },
};
