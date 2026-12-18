/** 鈴鳴つづりのライフル（ツール / hBP10-102 / Q776 ホスト発生源） */
function isFirstPlusTsuzuri(holomem, eng) {
  return !!holomem
    && eng._nameIs(holomem.stack[0], '鈴鳴つづり')
    && (eng._hasBloomLevel(holomem, '1st') || eng._hasBloomLevel(holomem, '2nd'));
}

export default {
  number: 'hBP10-102',
  attached: {
    artsPlus: (holomem, eng) => (eng._nameIs(holomem.stack[0], '鈴鳴つづり') ? 10 : 0),
    *onHostArtsUse(ctx) {
      if (!isFirstPlusTsuzuri(ctx.sourceHolomem, ctx.engine)) return;
      yield* ctx.dealSpecialDamageTo({
        target: { cheerCount: { gte: 3 } },
        amount: 20,
      });
    },
  },
  ai: { roleTags: ['removal', 'comboPiece'], playValue: 70, synergyWith: { names: ['鈴鳴つづり'] } },
};
