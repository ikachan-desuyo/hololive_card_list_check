/** 綺々羅々ヴィヴィ (hSD10-009) 紫・2nd・HP200 */
export default {
  number: 'hSD10-009',
  ai: { collabValue: ({ player, opp }) => (opp.hand.length > 0 && player.deck.length > 0 ? 22 : 0) },
  collabEffect: {
    name: '美の求道者',
    *run(ctx) {
      const n = ctx.opponent.hand.length;
      if (n <= 0) return;
      yield* ctx.lookTopDeckAndPick({
        count: n, pick: 1, upTo: false, revealPicked: false,
        dest: 'hand', rest: 'shuffle',
        title: '手札に加えるカードを選択',
      });
    },
  },
  arts: {
    'ヴィジランスヴィーナス': {
      dmgBonus: (ctx) => ctx.opponent.hand.length * 10,
    },
  },
};
