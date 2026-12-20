/** 紫咲シオン (hBP04-060) 紫・1st・Buzz */
export default {
  number: 'hBP04-060',
  ai: { roleTags: ['removal', 'disrupt'], bloomValue: ({ opp }) => (opp.center && opp.archive.some((c) => c.kind === 'cheer') ? 30 : 0), },
  bloomEffect: {
    name: 'エールリバース',
    *run(ctx) {
      if (!ctx.opponent.center) return;
      yield* ctx.sendCheerFromArchive({
        side: 'opp',
        target: { zone: 'center' },
        count: 1,
        optional: true,
        title: '相手のセンターホロメンに送るエールを相手のアーカイブから選択',
      });
    },
  },
  arts: {
    'ゲーム配信中': {
      *run(ctx) {
        const dmg = (ctx.opponent.center?.cheers.length || 0) * 10;
        if (dmg > 0) {
          yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, side: 'opp', amount: dmg, select: 'all' });
        }
      },
    },
  },
};
