/**
 * 夏色まつり (hBP07-084) 黄・2nd・HP210
 * ギフト「一緒にゲームしよ」: 相手ターンにダウン時、アーカイブのLIMITEDサポート1枚をデッキ下に戻してこのカードのみ手札へ (Q604)
 * アーツ「やっぱり、FPSとか？」(90): アーカイブのエール1枚を自ホロメンに送る
 */
export default {
  number: 'hBP07-084',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const ret = yield* ctx.returnCardsToDeck({
        from: 'archive', match: { kind: 'support', limited: true },
        count: 1, optional: true, dest: 'bottom', order: false,
        title: 'アーカイブのLIMITEDサポート1枚をデッキの下に戻して、このホロメンを手札に戻す？（任意）',
      });
      if (ret.length === 0) return;
      const downed = ctx.sourceHolomem;
      const self = ctx.sourceCard;
      const idx = downed.stack.indexOf(self);
      if (idx !== -1) {
        downed.stack.splice(idx, 1);
        ctx.addToHand(self);
        ctx.log('夏色まつり「一緒にゲームしよ」: このカード1枚を手札に戻した（残りはアーカイブ）');
      }
    },
  },
  arts: {
    'やっぱり、FPSとか？': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({ target: {}, count: 1, title: 'アーカイブから送るエールを選択' });
      },
    },
  },
};
