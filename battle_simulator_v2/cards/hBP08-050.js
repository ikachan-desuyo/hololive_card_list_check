/**
 * 水宮枢 (hBP08-050) 青・1st
 * ギフト「君に任せちゃおうかな？」: 相手ターンにダウンした時、エールデッキ上1枚を自バックへ
 * アーツ「雪だるまつくろっ」(20): アーカイブのエール1枚を自ホロメンへ送る
 */
export default {
  number: 'hBP08-050',
  ai: { cheerGain: 1 },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx || ctx.player.cheerDeck.length === 0) return;
      const downed = ctx.sourceHolomem;
      const pickable = (e) => e.pos.zone === 'back' && e.holomem !== downed;
      const backs = ctx.holomems('self', pickable);
      if (backs.length === 0) return;
      const target = backs.length === 1
        ? backs[0]
        : yield ctx.chooseHolomem({
          side: 'self', filter: pickable,
          title: 'エールデッキの上から1枚を送るバックホロメンを選択',
        });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
  arts: {
    '雪だるまつくろっ': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({ target: {}, count: 1, title: 'アーカイブから送るエールを選択' });
      },
    },
  },
};
