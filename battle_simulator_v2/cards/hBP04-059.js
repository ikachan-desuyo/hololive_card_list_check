/** ラプラス・ダークネス (hBP04-059) 紫・2nd */
export default {
  number: 'hBP04-059',
  ai: { roleTags: ['draw', 'removal', 'comboPiece'], bloomValue: ({ engine, idx, player }) => (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP04-059:YesMyDark' && m.ownerIdx === idx) || player.hand.length === 0 ? 0 : 28), },
  bloomEffect: {
    name: 'Yes My Dark！',
    *run(ctx) {
      const KEY = 'hBP04-059:YesMyDark';
      if (ctx.oncePerTurnUsed(KEY) || ctx.player.hand.length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        optional: true,
        title: '「Yes My Dark！」を発動しますか？（手札1枚をアーカイブ→サイコロ3回）',
      });
      if (!paid.paid) return;
      ctx.markOncePerTurn(KEY);
      const rolls = yield* ctx.rollDiceMany(3);
      const odds = rolls.filter((v) => v % 2 === 1).length;
      if (odds > 0) ctx.draw(odds);
    },
  },
  arts: {
    '吾輩最強伝説': {
      *run(ctx) {
        const count = ctx.abilityDiceCountThisTurn();
        if (count > 0) {
          yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: count * 10, select: 'unique' });
        }
      },
    },
  },
};
