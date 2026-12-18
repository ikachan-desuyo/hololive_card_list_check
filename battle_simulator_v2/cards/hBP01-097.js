/** 不知火フレア (hBP01-097) 無色・Spot */
export default {
  number: 'hBP01-097',
  collabEffect: {
    name: 'それは「愛と絆の物語」',
    *run(ctx) {
      yield* ctx.swapStage('self', { zone: 'center' }, { zone: 'back', rested: false }, {
        title: 'センターと交代させるバックホロメン（お休みしていない）を選択',
      });
    },
  },
};
