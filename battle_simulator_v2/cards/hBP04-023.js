/** 儒烏風亭らでん (hBP04-023) 緑・1st */
export default {
  number: 'hBP04-023',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['ReGLOSS'] } },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true, tag: 'ReGLOSS' },
        count: 1,
        optional: true,
        title: '付け替えるエールを選択（任意）',
      });
    },
  },
};
