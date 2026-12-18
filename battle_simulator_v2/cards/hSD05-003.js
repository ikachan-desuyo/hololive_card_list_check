/** 轟はじめ (hSD05-003) 白・Debut・HP60 */
export default {
  number: 'hSD05-003',
  collabEffect: {
    name: 'こんちくわ',
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center', tag: 'ReGLOSS' }, select: 'all', kind: 'artsPlus', amount: 10, description: 'このターン、自分の#ReGLOSSセンターホロメンのアーツ+10' });
    },
  },
};
