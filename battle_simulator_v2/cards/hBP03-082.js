/** 音乃瀬奏 (hBP03-082) 黄・1st */
export default {
  number: 'hBP03-082',
  bloomEffect: {
    name: 'ここが私のステージだから！',
    *run(ctx) {
      yield* ctx.moveCheers({
        to: { self: true },
        min: 0,
        max: 2,
        optional: true,
        title: '付け替えるエールを選択（1～2枚／任意）',
      });
    },
  },
};
