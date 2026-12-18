/**
 * ラプラス・ダークネス (hBP07-072) 紫・1st・HP150
 * ブルームエフェクト「Secret Love -La+-」: 自#秘密結社holoX 1人を選びサイコロ3回→奇数回数×10アーツ+
 */
export default {
  number: 'hBP07-072',
  ai: { bloomValue: 40 },
  bloomEffect: {
    name: 'Secret Love -La+-',
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.hasTag(e.top, '秘密結社holoX'),
        title: 'アーツ+10する #秘密結社holoX ホロメンを選択',
      });
      if (!target) return;
      const rolls = yield* ctx.rollDiceMany(3);
      const odd = rolls.filter((v) => v % 2 === 1).length;
      if (odd === 0) return;
      yield* ctx.buffHolomems({
        target: { only: target.holomem }, kind: 'artsPlus', amount: odd * 10,
        description: `このターン、${target.top.name} のアーツ+${odd * 10}（奇数${odd}回）`,
      });
    },
  },
};
