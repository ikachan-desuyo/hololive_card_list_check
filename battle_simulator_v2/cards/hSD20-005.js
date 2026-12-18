/**
 * 百灯キョーコ (hSD20-005) 1st・赤・#アソビ★まわり隊！
 * ブルームエフェクト「差し伸べる手」:
 *   自分のステージの#アソビ★まわり隊！を持つホロメン1人を選ぶ。
 *   このターンの間、選んだホロメンのアーツ+20。
 */
export default {
  number: 'hSD20-005',
  bloomEffect: {
    name: '差し伸べる手',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { tag: 'アソビ★まわり隊！' },
        select: 'choose',
        count: 1,
        kind: 'artsPlus',
        amount: 20,
        description: '選んだ#アソビ★まわり隊！のアーツ+20（このターン）',
      });
    },
  },
  ai: {
    bloomValue: 10,
    roleTags: ['comboPiece'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
  },
};
