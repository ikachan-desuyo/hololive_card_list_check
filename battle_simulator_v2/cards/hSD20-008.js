/**
 * 宙科そぴあ (hSD20-008) Debut・青・#アソビ★まわり隊！
 * ギフト「夢は弾けるビッグバン！」:
 *   相手のターンで、このホロメンがダウンした時、自分のデッキを1枚引く。
 */
export default {
  number: 'hSD20-008',
  triggers: {
    onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      ctx.draw(1);
    },
  },
  ai: {
    roleTags: ['draw'],
    synergyWith: { tags: ['アソビ★まわり隊！'] },
  },
};
