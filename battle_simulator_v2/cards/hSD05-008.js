/** 轟はじめ (hSD05-008) 白・1st・HP230・Buzz */
export default {
  number: 'hSD05-008',
  arts: {
    '……なんか、番長っぽくなってきたかも！': {
      *run(ctx) {
        yield* ctx.addTurnBuff({ target: { tag: 'ReGLOSS', level: 'Debut' }, select: 'choose', kind: 'artsPlus', amount: 40, title: 'このターン アーツ+40する #ReGLOSS Debutホロメンを選択' });
      },
    },
  },
};
