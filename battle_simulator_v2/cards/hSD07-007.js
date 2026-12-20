/** 不知火フレア (hSD07-007) 黄・1st・HP150 */
export default {
  number: 'hSD07-007',
  ai: { bloomValue: ({ engine, player, holomem }) => (player.back.includes(holomem) && player.collab && engine.effectiveHp(player.collab) - (player.collab.damage || 0) <= 70 ? 24 : 0) },
  bloomEffect: {
    name: 'また一つ成長した私を',
    zone: ['back'],
    *run(ctx) {
      if (!ctx.inSourceZone('back')) return;
      const collab = ctx.findHolomems('self', { zone: 'collab', remainHp: { lte: 70 } })[0];
      if (!collab) return;
      const remaining = ctx.engine.effectiveHp(collab.holomem) - (collab.holomem.damage || 0);
      const ok = yield ctx.confirm(`コラボの ${collab.top.name}（残りHP${remaining}）とこのホロメンを交代しますか？`);
      if (!ok) return;
      yield* ctx.swapStage('self', { self: true }, { only: collab.holomem });
    },
  },
};
