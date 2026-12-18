/** 白銀ノエル (hSD09-005) 白・Debut・HP100 */
export default {
  number: 'hSD09-005',
  collabEffect: {
    name: '3期生の海の家',
    *run(ctx) {
      const count = new Set(ctx.findHolomems('self', { tag: '3期生' }).map(({ top }) => top.name)).size;
      if (count === 0) return;
      yield* ctx.addTurnBuff({ target: { zone: 'center', level: '2nd' }, select: 'all', kind: 'artsPlus', amount: count * 10, description: `このターン、センターの2ndホロメンのアーツ+${count * 10}` });
    },
  },
};
