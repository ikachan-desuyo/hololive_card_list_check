/** アユンダ・リス (hBP03-078) 黄・2nd */
export default {
  number: 'hBP03-078',
  ai: { synergyWith: { tags: ['ID1期生'] } },
  bloomEffect: {
    name: 'マジカルサポート',
    *run(ctx) {
      yield* ctx.moveCheers({
        from: { tag: 'ID1期生' },
        to: {},
        count: 1,
        optional: true,
        title: '付け替えるエール（#ID1期生に付いている）を選択（任意）',
      });
    },
  },
  arts: {
    '魔法の森のリスの女の子': {
      dmgBonus(ctx) {
        let bonus = 0;
        if (ctx.cheerCountOfColor(ctx.sourceHolomem, '緑') > 0) bonus += 50;
        if (ctx.cheerCountOfColor(ctx.sourceHolomem, '青') > 0) bonus += 50;
        return bonus;
      },
    },
  },
};
