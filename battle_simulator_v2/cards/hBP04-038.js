/** 宝鐘マリン (hBP04-038) 赤・2nd */
export default {
  number: 'hBP04-038',
  ai: { roleTags: ['removal', 'finisher'] },
  bloomEffect: {
    name: 'どこ見ちゃってるのかな～！！♥♡',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, side: 'opp', amount: 10, select: 'all' });
    },
  },
  arts: {
    'えっち♥♥': {
      dmgBonus: (ctx) => Math.max(0, (ctx.sourceHolomem?.stack.length || 1) - 1) * 20,
    },
  },
};
