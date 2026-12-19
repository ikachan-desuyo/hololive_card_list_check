/**
 * 桃鈴ねね (hBP07-083) 黄・2nd・HP200
 * ブルームエフェクト「みんなのエナジードリンク」: [センター限定]次の相手ターン終了まで全員アーツ+40、さらに自2nd〈桃鈴ねね〉全員+60
 * アーツ「オーバーチアリーディング」(100): 相手センターかコラボのエール1枚を相手エールデッキ下へ
 */
export default {
  number: 'hBP07-083',
  ai: { bloomValue: ({ engine, holomem }) => (holomem && engine._zoneOf(holomem) === 'center' ? 60 : 0) },
  bloomEffect: {
    name: 'みんなのエナジードリンク',
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      for (const side of ['self', 'opp']) {
        yield* ctx.buffHolomems({
          side, target: {}, kind: 'artsPlus', amount: 40, duration: 'oppTurn',
          description: 'みんなのエナジードリンク: 全ホロメンのアーツ+40（次の相手のターン終了まで）',
        });
      }
      yield* ctx.buffHolomems({
        target: { name: '桃鈴ねね', level: '2nd' }, kind: 'artsPlus', amount: 60, duration: 'oppTurn',
        description: 'みんなのエナジードリンク: 2nd〈桃鈴ねね〉のアーツ+60（次の相手のターン終了まで）',
      });
    },
  },
  arts: {
    'オーバーチアリーディング': {
      *run(ctx) {
        const target = yield ctx.chooseHolomem({
          side: 'opp',
          filter: (e) => (e.pos.zone === 'center' || e.pos.zone === 'collab') && e.holomem.cheers.length > 0,
          title: 'エールをエールデッキの下に戻す相手ホロメンを選択（センターかコラボ）',
          intent: 'cheerSource',
        });
        if (!target) return;
        yield* ctx.returnCheerToCheerDeckBottom({
          from: 'stage', side: 'opp', target: { only: target.holomem }, count: 1,
        });
      },
    },
  },
};
