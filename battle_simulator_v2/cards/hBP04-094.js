/** まいたけダンス (hBP04-094) サポート・イベント */
const canResolveRaden = (ctx, e) => {
  if (!ctx.nameIs(e.top, '儒烏風亭らでん')) return false;
  if (e.holomem.cheers.length >= 3) return true; // Q406: 3枚以上なら0枚移動でも+10で状態変化あり
  return ctx.holomems('self', (o) => o.holomem !== e.holomem && o.holomem.cheers.length > 0).length > 0;
};

export default {
  number: 'hBP04-094',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['儒烏風亭らでん'] } },
  support: {
    canUse: (ctx) => ctx.holomems('self', (e) => canResolveRaden(ctx, e)).length > 0,
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => canResolveRaden(ctx, e),
        title: '〈儒烏風亭らでん〉を選択',
      });
      if (!target) return;
      const raden = target.holomem;
      const mustMove = raden.cheers.length < 3; // Q429: 2枚以下なら1枚以上の付け替え必須
      yield* ctx.moveCheers({
        to: { only: raden },
        min: mustMove ? 1 : 0,
        max: 2,
        optional: !mustMove,
        excludeSameHost: true,
      });
      if (raden.cheers.length >= 3) {
        yield* ctx.addTurnBuff({ target: { only: raden }, select: 'all', kind: 'artsPlus', amount: 10 });
      }
    },
  },
};
