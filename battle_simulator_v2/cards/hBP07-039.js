/**
 * 赤井はあと (hBP07-039) 赤・1st・HP160
 * ギフト「血ゃ舞ってる奴いる！？」[T1]: 自ターンに自〈赤井はあと〉デッキ戻り時、アーカイブのエール1枚を自身に送れる
 * アーツ「俺の名は〝ちゃまお〟漢の中の漢だ！」(50): 相手センターに特殊20
 */
export default {
  number: 'hBP07-039',
  triggers: {
    *onReturnedToDeck(ctx) {
      if (ctx.state.turnPlayer !== ctx.playerIdx) return;
      if (!ctx.sourceHolomem || !ctx.nameIs(ctx.sourceHolomem.stack[0], '赤井はあと')) return;
      if (!(ctx.returnedToDeckInfo?.cards || []).some((c) => ctx.nameIs(c, '赤井はあと'))) return;
      if (ctx.oncePerTurnUsed('hBP07-039:cheer')) return;
      const sent = yield* ctx.sendCheerFromArchive({
        target: { self: true }, count: 1, optional: true,
        title: 'このホロメンに送るエールをアーカイブから選択（任意）',
      });
      if (sent.length > 0) ctx.markOncePerTurn('hBP07-039:cheer');
    },
  },
  arts: {
    '俺の名は〝ちゃまお〟漢の中の漢だ！': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 20 });
      },
    },
  },
};
