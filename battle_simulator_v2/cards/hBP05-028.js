/** 獅白ぼたん (hBP05-028) 緑・1st・Buzz */
export default {
  number: 'hBP05-028',
  ai: { roleTags: ['draw', 'removal'], synergyWith: { names: ['獅白ぼたん'] } },
  triggers: {
    *onSpecialDamageDealt(ctx) {
      const self = ctx.sourceHolomem;
      if (!self || !ctx.nameIs(self.stack[0], '獅白ぼたん') || !ctx.inSourceZone('center')) return;
      const info = ctx.specialDealt;
      if (!info || info.amount < 30) return;
      const fromBotan = info.source
        ? ctx.nameIs(info.source.stack[0], '獅白ぼたん')
        : (info.sourceOshiCard ? ctx.nameIs(info.sourceOshiCard, '獅白ぼたん') : false);
      const key = `hBP05-028:draw:${self.uid ?? 'default'}`;
      if (!fromBotan || ctx.oncePerTurnUsed(key)) return;
      ctx.markOncePerTurn(key);
      ctx.draw(1);
    },
  },
  arts: {
    'ここからが俺たちのスタートだ': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'stageCheer',
          from: { name: '獅白ぼたん' },
          count: 1,
          optional: true,
          title: '〈獅白ぼたん〉のエール1枚をアーカイブして特殊ダメージ30を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 30, select: 'unique' });
      },
    },
  },
};
