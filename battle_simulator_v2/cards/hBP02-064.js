/** 一伊那尓栖 (hBP02-064) 紫・1st・Buzz */
export default {
  number: 'hBP02-064',
  ai: { synergyWith: { tags: ['Myth'] } },
  arts: {
    'アルカイックスマイル': {
      dmgBonus(ctx) {
        return ctx.countCards('archive', { kind: 'holomen', tag: 'Myth' }) >= 10 ? 50 : 0;
      },
      *run(ctx) {
        if (ctx.countCards('archive', { kind: 'holomen', tag: 'Myth' }) < 5) return;
        yield* ctx.moveCheers({
          from: { self: true },
          to: { excludeSelf: true },
          count: 1,
          optional: true,
          title: '他のホロメンに付け替えるエールを選択（任意）',
        });
      },
    },
  },
};
