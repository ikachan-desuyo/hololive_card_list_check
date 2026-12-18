/**
 * 雪花ラミィ (hBP09-078) ホロメン・黄・Debut (HP: 130)
 * コラボエフェクト「熱を帯びた瞳」:
 *   自分が後攻で最初のターンなら、自分のデッキを3枚引き、手札1枚をアーカイブする。
 *   アーカイブしたカードが#ラミィのお酒を持たないなら、さらに自分の手札1枚をアーカイブする。
 */
export default {
  number: 'hBP09-078',

  collabEffect: {
    name: '熱を帯びた瞳',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      ctx.draw(3);
      if (ctx.player.hand.length === 0) return;
      const first = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        title: 'アーカイブする手札1枚目を選択',
      });
      const discarded = first.items?.[0];
      if (!discarded || ctx.hasTag(discarded, 'ラミィのお酒')) return;
      if (ctx.player.hand.length === 0) return;
      yield* ctx.payCost({
        type: 'hand',
        count: 1,
        title: '#ラミィのお酒ではなかったため、追加でアーカイブする手札を選択',
      });
    },
  },

  ai: {
    roleTags: ['draw'],
    synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒', '5期生'] },
  },
};
