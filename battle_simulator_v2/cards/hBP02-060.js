/** 癒月ちょこ (hBP02-060) 紫・1st・Buzz */
export default {
  number: 'hBP02-060',
  ai: { roleTags: ['removal'] },
  bloomEffect: {
    name: '誘惑の視線',
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.pos.zone === 'back',
        title: 'HP50回復するバックホロメンを選択（任意）',
        optional: true,
      });
      if (!target) return;
      const before = target.holomem.damage;
      ctx.heal(target.holomem, 50);
      const dmg = Math.floor((before - target.holomem.damage) / 10) * 10;
      if (dmg > 0) yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: dmg });
    },
  },
};
