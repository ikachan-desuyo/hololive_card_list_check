/** 七詩ムメイ (hBP01-020) 白・2nd */
export default {
  number: 'hBP01-020',
  ai: { roleTags: ['search', 'finisher'], synergyWith: { tags: ['Promise'] } },
  collabEffect: {
    name: 'あの日の約束',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', tag: 'Promise' },
        title: '手札に加える#Promiseのホロメンを選択',
      });
    },
  },
  arts: {
    'みんな一緒に': {
      *run(ctx) {
        const backCount = ctx.holomems('self', { zone: 'back' }).length;
        const amount = backCount * 10;
        if (amount <= 0) return;
        // 2026-03-13 裁定変更: 解決時のセンター/コラボ個体に固定
        const targets = [ctx.player.center, ctx.player.collab].filter(Boolean);
        if (targets.length === 0) return;
        const targetUids = targets.map((h) => h.uid).filter((u) => u != null);
        const allHaveUid = targetUids.length === targets.length;
        ctx.addTurnModifier({
          kind: 'artsPlus',
          amount,
          ownerIdx: ctx.playerIdx,
          ...(allHaveUid ? { targetUids } : {}),
          match: (h) => (allHaveUid ? targetUids.includes(h?.uid) : targets.includes(h)),
          description: `このターン、解決時のセンター/コラボのアーツ+${amount}（バック${backCount}人）`,
        });
      },
    },
  },
};
