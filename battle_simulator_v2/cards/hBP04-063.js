/** 古石ビジュー (hBP04-063) 紫・Debut */
export default {
  number: 'hBP04-063',
  ai: { roleTags: ['draw'] },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer !== ctx.playerIdx) ctx.draw(1);
    },
  },
};
