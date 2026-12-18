/**
 * 轟はじめ (hBP09-018) ホロメン・白・1st (HP: 150)
 * ブルームエフェクト「はじめのジャケット」:
 *   [センターポジション限定]自分のデッキを2枚引く。
 * アーツ「おちょなびたふくそー」(無 30+):
 *   [コラボポジション限定]このアーツ+20。
 */
export default {
  number: 'hBP09-018',

  bloomEffect: {
    name: 'はじめのジャケット',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      ctx.draw(2);
    },
  },

  arts: {
    'おちょなびたふくそー': {
      dmgBonus(ctx) {
        return ctx.inSourceZone('collab') ? 20 : 0;
      },
    },
  },

  ai: {
    roleTags: ['draw'],
    bloomValue: ({ engine, holomem }) => (engine?._zoneOf(holomem) === 'center' ? 3 : 0),
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
  },
};
