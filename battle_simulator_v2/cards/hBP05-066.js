/** 不知火フレア (hBP05-066) 黄・1st */
export default {
  number: 'hBP05-066',
  ai: { roleTags: ['draw', 'finisher'], synergyWith: { tags: ['3期生'] } },
  arts: {
    '氷姿雪魄': {
      dmgBonus: (ctx) => new Set(ctx.findHolomems('self', { tag: '3期生' }).map((e) => e.top.name)).size * 10,
    },
  },
  triggers: {
    *onAllyArtsUse(ctx) {
      if (!ctx.inSourceZone('collab')) return;
      const user = ctx.attackInfo?.sourceHolomem;
      if (!user || ctx.engine._zoneOf(user) !== 'center' || !(user.stack[0].tags || []).includes('3期生')) return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        optional: true,
        title: '手札1枚をアーカイブして1ドロー（任意）',
      });
      if (paid.paid) ctx.draw(1);
    },
  },
};
