/**
 * 夏色まつり (hBP09-086) ホロメン・黄・1st (HP: 170)
 * ブルームエフェクト「おまつり騒ぎ」:
 *   自分の推しホロメンが〈夏色まつり〉なら、自分のデッキの上から5枚を見る。
 *   その中から、LIMITEDのサポート1枚を公開し、手札に加える。
 *   そして残ったカードを好きな順でデッキの下に戻す。
 */
export default {
  number: 'hBP09-086',

  bloomEffect: {
    name: 'おまつり騒ぎ',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '夏色まつり')) return;
      yield* ctx.lookTopDeckAndPick({
        count: 5,
        match: { kind: 'support', limited: true },
        max: 1,
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        revealPicked: true,
        upTo: true,
        title: '手札に加えるLIMITEDサポートを選択',
      });
    },
  },

  ai: {
    roleTags: ['search'],
    synergyWith: { names: ['夏色まつり'], tags: ['1期生'] },
    bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '夏色まつり') && player.deck.length > 0 ? 34 : 0),
  },
};
