/** 轟はじめ (hSD05-009) 白・2nd・HP180 */
export default {
  number: 'hSD05-009',
  bloomEffect: {
    name: 'ダンスでこの世界に彩を！',
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { kind: 'holomen', level: ['Debut', '1st'], tag: 'ReGLOSS' }, count: 1, title: '手札に加える #ReGLOSS の[Debut/1st]ホロメンを選択' });
    },
  },
  arts: {
    '滅紫の雷': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { excludeName: '轟はじめ', tag: 'ReGLOSS' }).length > 0 ? 30 : 0),
    },
  },
};
