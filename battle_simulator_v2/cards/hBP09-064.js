/**
 * 綺々羅々ヴィヴィ (hBP09-064) ホロメン・紫・Debut (HP: 130)
 * アーツ「もう離せへんで～」(紫 20+):
 *   相手の手札が4枚以上あるなら、このアーツ+20。
 */
export default {
  number: 'hBP09-064',

  arts: {
    'もう離せへんで～': {
      dmgBonus(ctx) {
        return ctx.opponent.hand.length >= 4 ? 20 : 0;
      },
    },
  },

  ai: {
    roleTags: ['finisher'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
  },
};
