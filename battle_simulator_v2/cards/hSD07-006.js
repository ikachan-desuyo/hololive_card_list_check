/** 不知火フレア (hSD07-006) 黄・1st・HP120 */
export default {
  number: 'hSD07-006',
  bloomEffect: {
    name: 'エルフレンドのさえずり',
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { name: 'エルフレンド' }, count: 1, title: '手札に加える〈エルフレンド〉を選択' });
    },
  },
  arts: {
    'キミを1番好きなのはわたしぃ～♡': {
      dmgBonus: (ctx) => (ctx.player.life.length <= 3 ? 30 : 0),
    },
  },
};
