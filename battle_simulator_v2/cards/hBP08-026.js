/**
 * セシリア・イマーグリーン (hBP08-026) 緑・2nd・HP200
 * コラボエフェクト「機巧のシュトライヒ」: 自お休み#Justice 2+なら自身アーツ+50
 */
export default {
  number: 'hBP08-026',
  ai: { collabValue: ({ engine, player }) => (engine._stageHolomems(player).filter((h) => h.rested && (h.stack[0].tags || []).includes('Justice')).length >= 2 ? 50 : 0) },
  collabEffect: {
    name: '機巧のシュトライヒ',
    *run(ctx) {
      if (ctx.findHolomems('self', { rested: true, tag: 'Justice' }).length < 2) return;
      yield* ctx.buffHolomems({
        select: 'self', kind: 'artsPlus', amount: 50,
        description: `このターンの間、${ctx.sourceHolomem.stack[0].name} のアーツ+50`,
      });
    },
  },
};
