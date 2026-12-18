/** オーロ・クロニー (hBP01-092) 青・Debut */
export default {
  number: 'hBP01-092',
  arts: {
    'クロにちは～': {
      *run(ctx) {
        yield* ctx.moveCheers({
          from: { self: true },
          to: { excludeSelf: true, tag: 'Promise' },
          count: 1,
          optional: true,
          title: '付け替えるエール1枚を選択（任意）',
        });
      },
    },
  },
};
