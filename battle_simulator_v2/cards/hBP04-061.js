/** クレイジー・オリー (hBP04-061) 紫・2nd */
export default {
  number: 'hBP04-061',
  ai: { roleTags: ['wall', 'finisher'], synergyWith: { names: ['クレイジー・オリー'], tags: ['ID2期生'] }, bloomValue: () => 0, },
  bloomEffect: {
    name: 'オリーを見てください！',
    *run(ctx) {
      if (ctx.bloomSourceSkill !== 'SP推しスキル:蘇るオリー') return;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: 'クレイジー・オリー' },
        title: 'HPをすべて回復する〈クレイジー・オリー〉を選択',
      });
      if (target) ctx.healAll(target.holomem);
    },
  },
  arts: {
    'HOLOROの魂': {
      dmgBonus: (ctx) => ctx.findHolomems('self', { excludeSelf: true, level: '2nd', tag: 'ID2期生' }).length * 20,
    },
  },
};
