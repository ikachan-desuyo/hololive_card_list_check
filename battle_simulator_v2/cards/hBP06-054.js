/** 雪花ラミィ (hBP06-054) 青・2nd */
export default {
  number: 'hBP06-054',
  ai: { roleTags: ['removal', 'draw', 'finisher'], synergyWith: { names: ['雪民'] }, bloomValue: ({ engine, holomem }) => { const n = (holomem?.attachments || []).filter((a) => engine._nameIs(a, '雪民')).length; return n === 0 ? 0 : (n >= 3 ? 52 : 38); }, },
  bloomEffect: {
    name: '有言実行！！',
    *run(ctx) {
      const count = (ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, '雪民')).length;
      if (count === 0) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 20, select: 'unique' });
      ctx.draw(count >= 3 ? 2 : 1);
    },
  },
  arts: {
    '暖かい誕生日とその先へ': {
      dmgBonus: (ctx) => (ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, '雪民')).length * 10,
    },
  },
};
