/** 大神ミオ (hBP02-024) 緑・Debut */
export default {
  number: 'hBP02-024',
  arts: {
    'うちうち、うちだよ～大神ミオだよ～': {
      *run(ctx) {
        yield* ctx.moveCheers({
          to: { tag: 'JP' },
          count: 1,
          optional: true,
          title: '付け替えるエールを選択（任意）',
        });
      },
    },
  },
};
