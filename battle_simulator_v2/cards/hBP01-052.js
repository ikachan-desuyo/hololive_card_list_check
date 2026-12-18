/** アイラニ・イオフィフティーン (hBP01-052) 緑・Debut */
export default {
  number: 'hBP01-052',
  arts: {
    'スラマッパギ！': {
      *run(ctx) {
        yield* ctx.moveCheers({
          to: { tag: 'ID' },
          count: 1,
          optional: true,
          title: '付け替えるエールを選択（任意）',
        });
      },
    },
  },
};
