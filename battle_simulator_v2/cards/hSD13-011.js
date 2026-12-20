/** ジジ・ムリン (hSD13-011) 黄・1st・HP140 */
export default {
  number: 'hSD13-011',
  ai: { confirmValue: () => 12, bloomValue: ({ engine, holomem, opp }) => (opp.collab && holomem && (holomem.stack || []).some((c) => engine._hasBloomLevel(c, 'Debut')) ? 24 : 0), },
  bloomEffect: {
    name: 'I am Gonathan G.',
    *run(ctx) {
      if (ctx.findHolomems('opp', { zone: 'collab' }).length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'stackedLower', match: { level: 'Debut' }, count: 1, optional: true,
        title: '重なっているDebutホロメン1枚をアーカイブして相手のコラボに特殊ダメージ20を与えますか？',
      });
      if (!paid.paid) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 20 });
    },
  },
  arts: {
    'すべての意味を追い求めて': {
      dmgBonus: (ctx) => (ctx.sourceHolomem.stack.length <= 1 ? 20 : 0),
    },
  },
};
