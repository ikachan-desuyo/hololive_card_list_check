/**
 * AZKi (hBP07-068) 紫・2nd・HP210
 * コラボエフェクト「共に歩んできた軌跡」: 異なるカード名の自#0期生1人につき自身アーツ+20
 */
export default {
  number: 'hBP07-068',
  ai: { collabValue: () => 55 },
  collabEffect: {
    name: '共に歩んできた軌跡',
    *run(ctx) {
      const names = new Set(ctx.findHolomems('self', { tag: '0期生' }).map((e) => e.top?.name).filter(Boolean));
      const amount = names.size * 20;
      if (amount <= 0) return;
      yield* ctx.buffHolomems({
        select: 'self', kind: 'artsPlus', amount,
        description: `このターン、${ctx.sourceHolomem.stack[0].name} のアーツ+${amount}（異なる名前の#0期生 ${names.size}人）`,
      });
    },
  },
};
