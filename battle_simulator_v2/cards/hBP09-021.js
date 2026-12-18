/**
 * 轟はじめ (hBP09-021) ホロメン・白・2nd (HP: 200)
 * ギフト「ストイックダンサー」:
 *   このホロメンが相手のホロメンをダウンさせた時、自分のデッキの上から1枚をホロパワーにする。
 * アーツ「尽きることなき情熱」(白白 80+):
 *   このターンに自分のホロメンがバトンタッチしていたなら、このアーツ+80。
 */
export default {
  number: 'hBP09-021',

  triggers: {
    onOpponentDown(ctx) {
      ctx.millToHoloPower(1);
    },
  },

  arts: {
    '尽きることなき情熱': {
      dmgBonus(ctx) {
        return ctx.player.usedBatonTouchThisTurn ? 80 : 0;
      },
    },
  },

  ai: {
    roleTags: ['finisher', 'ramp'],
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
  },
};
