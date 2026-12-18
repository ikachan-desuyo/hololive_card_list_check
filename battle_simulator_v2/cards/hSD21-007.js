/**
 * 熱千めら (hSD21-007) 2nd・紫・#アソビ★まわり隊！
 * ギフト「火消しのサラマンダー」:
 *   このホロメンがダウンした時、自分のデッキを2枚引く。
 * アーツ「『ご利益』担当」100+:
 *   自分のアーカイブにギフトを持つホロメンが3枚以上あるなら、このアーツ+50。
 */
export default {
  number: 'hSD21-007',
  triggers: {
    onDown(ctx) {
      ctx.draw(2);
    },
  },
  arts: {
    '「ご利益」担当': {
      dmgBonus(ctx) {
        return ctx.countCards('archive', { kind: 'holomen', hasGift: true }) >= 3 ? 50 : 0;
      },
    },
  },
  ai: {
    bloomValue: 18,
    roleTags: ['draw', 'finisher'],
    synergyWith: { names: ['熱千めら'] },
  },
};
