/** 姫森ルーナ (hBP03-010) 白・Debut */
export default {
  number: 'hBP03-010',
  ai: { roleTags: ['draw'], synergyWith: { names: ['姫森ルーナ'] } },
  collabEffect: {
    name: 'お菓子の国のお姫様',
    *run(ctx) {
      if (ctx.player.center?.stack?.[0] && ctx.nameIs(ctx.player.center.stack[0], '姫森ルーナ')) ctx.draw(1);
    },
  },
};
