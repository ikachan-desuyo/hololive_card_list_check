/** AZKi (hBP01-046) 緑・1st */
export default {
  number: 'hBP01-046',
  bloomEffect: {
    name: '開拓者のみんながいたから',
    *run(ctx) {
      yield* ctx.moveCheers({
        min: 0,
        max: 3,
        distribute: true,
        optional: true,
        title: '付け替えるエールを選択（最大3枚・任意）',
      });
    },
  },
};
