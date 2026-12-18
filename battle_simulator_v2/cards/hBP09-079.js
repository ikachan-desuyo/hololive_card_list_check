/**
 * 雪花ラミィ (hBP09-079) ホロメン・黄・1st (HP: 160)
 * ブルームエフェクト「ねぽらぼのら担当」:
 *   自分のデッキの上から5枚を見る。その中から、#ラミィのお酒を持つサポート1枚を公開し、
 *   手札に加える。そして残ったカードを好きな順でデッキの下に戻す。
 * アーツ「令嬢のウィンク」(無 30):
 *   自分のサポートが付いているホロメンがいるなら、自分のデッキを1枚引く。
 */
export default {
  number: 'hBP09-079',

  bloomEffect: {
    name: 'ねぽらぼのら担当',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 5,
        match: { kind: 'support', tag: 'ラミィのお酒' },
        max: 1,
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        revealPicked: true,
        upTo: true,
        title: '手札に加える#ラミィのお酒を持つサポートを選択',
      });
    },
  },

  arts: {
    '令嬢のウィンク': {
      *run(ctx) {
        if (ctx.findHolomems('self', { hasAttachment: { kind: 'support' } }).length > 0) {
          ctx.draw(1);
        }
      },
    },
  },

  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒', '5期生'] },
  },
};
