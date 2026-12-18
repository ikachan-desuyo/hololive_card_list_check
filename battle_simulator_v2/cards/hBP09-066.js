/**
 * 綺々羅々ヴィヴィ (hBP09-066) ホロメン・紫・1st (HP: 160)
 * コラボエフェクト「ラッキッキーな呼び出し」:
 *   このターンの間、このホロメンのアーツ+20。相手の手札が7枚以上あるなら、
 *   かわりに、このターンの間、自分のステージの〈綺々羅々ヴィヴィ〉全員のアーツ+20。
 */
export default {
  number: 'hBP09-066',

  collabEffect: {
    name: 'ラッキッキーな呼び出し',
    *run(ctx) {
      if (ctx.opponent.hand.length >= 7) {
        yield* ctx.addTurnBuff({
          target: { name: '綺々羅々ヴィヴィ' },
          select: 'all',
          kind: 'artsPlus',
          amount: 20,
          description: 'このターン、〈綺々羅々ヴィヴィ〉全員のアーツ+20',
        });
      } else {
        yield* ctx.addTurnBuff({
          select: 'self',
          kind: 'artsPlus',
          amount: 20,
          description: 'このターン、このホロメンのアーツ+20',
        });
      }
    },
  },

  ai: {
    roleTags: ['finisher'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
  },
};
