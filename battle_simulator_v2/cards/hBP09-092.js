/**
 * 雨の日ヴィヴィ (hBP09-092) サポート・イベント・LIMITED
 * このカードは、自分の推しホロメンが〈綺々羅々ヴィヴィ〉でなければ使えない。
 * お互いそれぞれのデッキを2枚引く。その後、相手の手札が7枚以上あるなら、
 * このターンの間、自分のステージの〈綺々羅々ヴィヴィ〉全員のアーツ+30。
 */
export default {
  number: 'hBP09-092',

  support: {
    canUse(ctx) {
      return ctx.nameIs(ctx.player.oshi, '綺々羅々ヴィヴィ')
        && (
          ctx.player.deck.length > 0
          || ctx.opponent.deck.length > 0
          || (ctx.opponent.hand.length >= 7 && ctx.findHolomems('self', { name: '綺々羅々ヴィヴィ' }).length > 0)
        );
    },
    *run(ctx) {
      ctx.draw(2);
      ctx.draw(2, { side: 'opp' });
      if (ctx.opponent.hand.length >= 7) {
        yield* ctx.addTurnBuff({
          target: { name: '綺々羅々ヴィヴィ' },
          select: 'all',
          kind: 'artsPlus',
          amount: 30,
          description: '雨の日ヴィヴィ（〈綺々羅々ヴィヴィ〉全員アーツ+30）',
        });
      }
    },
  },

  ai: {
    roleTags: ['draw', 'finisher'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
    playValue: ({ opp }) => (opp.hand.length >= 5 ? 5 : 3),
  },
};
