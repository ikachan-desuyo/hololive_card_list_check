/** 夏色まつり (hBP04-082) 黄・2nd */
export default {
  number: 'hBP04-082',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { tags: ['1期生'] } },
  bloomEffect: {
    name: 'レッツ ショッピング',
    *run(ctx) {
      const rolls = new Set(ctx.findHolomems('self', { tag: '1期生' }).map((e) => e.top.name)).size;
      if (rolls === 0 || !ctx.sourceHolomem) return;
      const values = yield* ctx.rollDiceFlow({
        count: rolls,
        optional: true,
        title: `サイコロを${rolls}回振りますか？`,
      });
      const hi = values.filter((v) => v >= 4).length;
      if (hi > 0) ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem, { count: hi });
    },
  },
  arts: {
    'お気に入りみつけた': {
      dmgBonus: (ctx) => (ctx.sourceHolomem?.cheers.length || 0) * 20,
    },
  },
};
