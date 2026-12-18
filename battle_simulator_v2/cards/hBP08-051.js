/**
 * 水宮枢 (hBP08-051) 1st
 * ギフト「愛のエゴサ」: [センター限定]自〈水宮枢〉コラボ時、次の相手ターン終了まで相手センターのバトン無色+1
 * アーツ「8時間35分」: エールデッキ上1枚を自〈水宮枢〉へ送る
 */
export default {
  number: 'hBP08-051',
  ai: { cheerGain: 1 },
  triggers: {
    *onCollab(ctx) {
      if (!ctx.inSourceZone('center')) return;
      const collaber = ctx.collabInfo?.holomem;
      if (!collaber || !ctx.nameIs(collaber.stack[0], '水宮枢') || !ctx.opponent.center) return;
      yield* ctx.buffHolomems({
        side: 'opp', target: { zone: 'center' }, kind: 'batonCostReduce',
        amount: -1, duration: 'oppTurn', extra: { color: '無色' },
        title: 'バトンタッチに必要な無色+1にする相手のセンターホロメンを選択',
      });
    },
  },
  arts: {
    '8時間35分': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const cand = ctx.findHolomems('self', { name: '水宮枢' });
        if (cand.length === 0) return;
        const target = cand.length === 1
          ? cand[0]
          : yield ctx.chooseHolomem({
            side: 'self',
            filter: (e) => ctx.nameIs(e.top, '水宮枢'),
            title: 'エールを送る〈水宮枢〉を選択',
          });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
