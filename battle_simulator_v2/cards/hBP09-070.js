/**
 * 綺々羅々ヴィヴィ (hBP09-070) ホロメン・紫・2nd (HP: 200)
 * ギフト「ストロングコミュニケーター」:
 *   [センターポジション限定]相手の手札が7枚以上あるなら、このホロメンのアーツに必要な無色-2。
 * アーツ「ヴィヴェイシャスヴィジョン」(紫無無 120+):
 *   相手の手札が7枚以上あるなら、このアーツ+70。
 *   相手の手札が10枚以上あるなら、かわりに、このアーツ+100。
 */
export default {
  number: 'hBP09-070',

  artsCostDeltaAura(src, target, engine) {
    if (src !== target || engine._zoneOf(src) !== 'center') return [];
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return [];
    return engine.state.players[1 - ownerIdx].hand.length >= 7
      ? [{ color: '無色', delta: -2 }]
      : [];
  },

  arts: {
    'ヴィヴェイシャスヴィジョン': {
      dmgBonus(ctx) {
        const oppHand = ctx.opponent.hand.length;
        if (oppHand >= 10) return 100;
        if (oppHand >= 7) return 70;
        return 0;
      },
    },
  },

  ai: {
    roleTags: ['finisher', 'ramp'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
  },
};
