/** アユンダ・リス (hBP03-073) 黄・Debut */
export default {
  number: 'hBP03-073',
  ai: { synergyWith: { names: ['戌神ころね'] } },
  arts: {
    'ぷるぷる～': {
      *run(ctx) {
        yield* ctx.moveCheers({
          from: { self: true },
          to: { name: '戌神ころね' },
          count: 1,
          optional: true,
          title: '〈戌神ころね〉に付け替えるエールを選択（任意）',
        });
      },
    },
  },
};
