/** 儒烏風亭らでん (hSD15-005) 緑・Debut・HP100 */
export default {
  number: 'hSD15-005',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      yield* ctx.moveCheers({ from: { self: true }, to: { excludeSelf: true }, count: 1, optional: true, title: '付け替えるエールを選択（任意）' });
    },
  },
};
