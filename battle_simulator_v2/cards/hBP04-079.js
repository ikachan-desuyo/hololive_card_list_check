/** 夏色まつり (hBP04-079) 黄・Debut */
export default {
  number: 'hBP04-079',
  ai: { roleTags: ['ramp'] },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true },
        count: 1,
        optional: true,
        title: '付け替えるエールを選択（任意）',
      });
    },
  },
};
