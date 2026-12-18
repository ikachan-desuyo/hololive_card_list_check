/**
 * 宝鐘マリン (hEB01-015) Buzz 1st・青・#サマー
 * アーツ「隣、空けて待ってるんだけど...」60:
 *   このホロメンに重なっているホロメンが2枚以上あるなら、
 *   自分のステージのエール1枚をアーカイブできる：
 *   自分のエールデッキの上から1枚を自分のホロメンに送る。
 */
export default {
  number: 'hEB01-015',
  arts: {
    '隣、空けて待ってるんだけど...': {
      *run(ctx) {
        const h = ctx.sourceHolomem;
        if (!h || (h.stack.length - 1) < 2) return;
        const paid = yield* ctx.payCost({
          type: 'stageCheer',
          count: 1,
          optional: true,
          title: '自分のステージのエール1枚をアーカイブして、エールデッキの上から1枚を送りますか？',
        });
        if (!paid.paid || ctx.player.cheerDeck.length === 0) return;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          title: 'エールデッキの上から1枚を送るホロメンを選択',
        });
        if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
      },
    },
  },
  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['宝鐘マリン'] },
  },
};
