/**
 * 熱千めらの拍子木 (hSD21-008) サポート・ツール
 *
 * このツールが付いている〈熱千めら〉のアーツ+20。
 * ◆1st以上の〈熱千めら〉に付いていたら能力追加
 *   このホロメンが相手のホロメンをダウンさせた時、
 *   自分のデッキを1枚引き、手札1枚をアーカイブする。
 */
export default {
  number: 'hSD21-008',
  attached: {
    artsPlus(holomem, engine) {
      return engine._nameIs(holomem.stack[0], '熱千めら') ? 20 : 0;
    },
    *onOpponentDown(ctx) {
      const h = ctx.sourceHolomem;
      if (!h || !ctx.nameIs(h.stack[0], '熱千めら')) return;
      if (ctx.findHolomems('self', { self: true, minLevel: '1st' }).length === 0) return;
      ctx.draw(1);
      if (ctx.player.hand.length === 0) return;
      const card = yield ctx.chooseCard({
        cards: [...ctx.player.hand],
        title: 'アーカイブする手札を1枚選択',
        optional: false,
        intent: 'discard',
      });
      if (card) yield* ctx.archiveHandCard(card);
    },
  },
  ai: {
    playValue: 30,
    roleTags: ['draw'],
    synergyWith: { names: ['熱千めら'] },
  },
};
