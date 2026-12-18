/** ラプラス・ダークネス (hBP04-055) 紫・Debut */
export default {
  number: 'hBP04-055',
  ai: { roleTags: ['disrupt'] },
  collabEffect: {
    name: 'そこに跪け！',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        count: 1,
        optional: true,
        title: 'サイコロを振りますか？',
        branches: [{
          test: (v) => v >= 3,
          *run(c) {
            const target = yield c.chooseHolomem({
              side: 'opp',
              filter: { zone: 'back', rested: false },
              title: 'お休みさせる相手のバックホロメンを選択',
            });
            if (target) {
              target.holomem.rested = true;
              c.log(`${target.top.name} をお休みさせた`);
            }
          },
        }],
      });
    },
  },
  arts: {
    '我ら、エデンの星を統べる者！': {
      dmgBonus: (ctx) => ctx.findHolomems('opp', { rested: true }).length * 10,
    },
  },
};
