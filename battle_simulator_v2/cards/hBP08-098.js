/**
 * hololive Mythology (hBP08-098) サポート・イベント・LIMITED
 * 条件: 自ステージ全員#Myth
 * 効果: デッキ上4枚→2枚手札・残りアーカイブ
 */
export default {
  number: 'hBP08-098',
  ai: { supportValue: () => 30 },
  support: {
    canUse(ctx) {
      if (ctx.oncePerTurnUsed('hBP08-098:hololive Mythology') || ctx.player.deck.length === 0) return false;
      const stage = ctx.holomems('self');
      return stage.length > 0 && stage.every((e) => ctx.hasTag(e.top, 'Myth'));
    },
    *run(ctx) {
      ctx.markOncePerTurn('hBP08-098:hololive Mythology');
      yield* ctx.lookTopDeckAndPick({
        count: 4, min: 2, max: 2, upTo: false,
        dest: 'hand', rest: 'archive', orderRest: false,
        title: '手札に加えるカードを選択（2枚）',
      });
    },
  },
};
