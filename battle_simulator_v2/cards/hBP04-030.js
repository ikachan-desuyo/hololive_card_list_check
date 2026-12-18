/** セシリア・イマーグリーン (hBP04-030) 緑・1st */
export default {
  number: 'hBP04-030',
  ai: { roleTags: ['ramp'] },
  bloomEffect: {
    name: 'こんな旋律思いついたの',
    *run(ctx) {
      yield* ctx.moveCheers({ min: 1, max: 2, distribute: true, optional: true, excludeSameHost: true });
    },
  },
};
