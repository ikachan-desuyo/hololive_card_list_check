/**
 * 白銀ノエル (hBP07-022) 白・2nd・HP220
 * アーツ「元気もりもりさんでーまっする」(50): 自#3期生1人のアーツ必要無色-1（2nd〈白銀ノエル〉なら-2）
 * ギフト「筋肉は裏切らない！」: [コラボ限定]相手ターンに自#3期生センターがダウンした時、スタック全部を手札へ
 */
export default {
  number: 'hBP07-022',
  arts: {
    '元気もりもりさんでーまっする': {
      *run(ctx) {
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.hasTag(e.top, '3期生'),
          title: 'このターン アーツ必要無色を減らす #3期生 ホロメンを選択',
        });
        if (!target) return;
        const amount = ctx.nameIs(target.top, '白銀ノエル') && ctx.isBloomLevel(target.holomem, '2nd') ? 2 : 1;
        yield* ctx.buffHolomems({
          target: { only: target.holomem },
          kind: 'artCostReduce',
          amount,
          extra: { color: '無色' },
          description: `このターン、${target.top.name} のアーツ必要無色-${amount}`,
        });
      },
    },
  },
  triggers: {
    *onAnyDown(ctx) {
      if (!ctx.sourceHolomem || !ctx.nameIs(ctx.sourceHolomem.stack[0], '白銀ノエル')) return;
      if (!ctx.inSourceZone('collab')) return;
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const di = ctx.downedInfo;
      if (!di || di.ownerIdx !== ctx.playerIdx || di.zone !== 'center') return;
      if (!ctx.hasTag(di.holomem.stack[0], '3期生')) return;
      const cards = [...di.holomem.stack];
      di.holomem.stack.length = 0;
      for (const c of cards) ctx.addToHand(c);
      ctx.log(`白銀ノエル「筋肉は裏切らない！」: 重なっているホロメン${cards.length}枚を手札に戻した`);
    },
  },
};
