/**
 * 宝鐘マリン (hEB01-016) 2nd・青・#サマー
 * アーツ「一生、マリンのトリコでしょ？」40+:
 *   このホロメンに重なっているホロメンが3枚以上あるなら、このアーツ+50。
 */
export default {
  number: 'hEB01-016',
  arts: {
    '一生、マリンのトリコでしょ？': {
      dmgBonus(ctx) {
        const h = ctx.sourceHolomem;
        return h && (h.stack.length - 1) >= 3 ? 50 : 0;
      },
    },
  },
  ai: {
    roleTags: ['finisher'],
    synergyWith: { names: ['宝鐘マリン'] },
  },
};
