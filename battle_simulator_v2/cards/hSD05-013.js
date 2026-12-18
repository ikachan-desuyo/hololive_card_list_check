/** 音乃瀬奏 (hSD05-013) 黄・Debut・HP90 */
export default {
  number: 'hSD05-013',
  collabEffect: {
    name: 'クレッシェンドな日々',
    *run(ctx) {
      yield* ctx.moveCheers({ to: { excludeSelf: true }, count: 1, optional: true, title: '付け替えるエールを選択（任意）' });
    },
  },
};
