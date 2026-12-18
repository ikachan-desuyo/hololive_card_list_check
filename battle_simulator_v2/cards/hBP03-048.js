/** 火威青 (hBP03-048) 青・1st */
export default {
  number: 'hBP03-048',
  ai: { synergyWith: { tags: ['ReGLOSS'] } },
  arts: {
    'ReGLOSSのボーイッシュ担当': {
      *run(ctx) {
        yield* ctx.moveCheers({
          from: { self: true },
          to: { zone: 'back', tag: 'ReGLOSS' },
          count: 1,
          optional: true,
          title: '付け替えるエールを選択（任意）',
        });
      },
    },
  },
};
