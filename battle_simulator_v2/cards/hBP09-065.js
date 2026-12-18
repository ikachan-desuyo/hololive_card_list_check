/**
 * 綺々羅々ヴィヴィ (hBP09-065) ホロメン・紫・Debut (HP: 120)
 * コラボエフェクト「キラキラなプレゼント」:
 *   自分が後攻で最初のターンなら、自分のデッキから、〈綺々羅々ヴィヴィ〉2枚を公開し、
 *   手札に加える。そして自分のデッキをシャッフルする。相手は、自身のデッキを1枚引く。
 */
export default {
  number: 'hBP09-065',

  collabEffect: {
    name: 'キラキラなプレゼント',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', name: '綺々羅々ヴィヴィ' },
        count: 2,
        reveal: true,
        shuffle: true,
        title: '手札に加える〈綺々羅々ヴィヴィ〉を選択',
      });
      ctx.draw(1, { side: 'opp' });
    },
  },

  ai: {
    roleTags: ['search'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
  },
};
