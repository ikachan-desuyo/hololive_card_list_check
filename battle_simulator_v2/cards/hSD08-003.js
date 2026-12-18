/** 天音かなた (hSD08-003) 白・2nd・HP200 */
export default {
  number: 'hSD08-003',
  bloomEffect: {
    name: '相談のるよ',
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { kind: 'holomen', level: 'Debut', tag: '4期生' }, count: 1, title: '手札に加える #4期生 Debutホロメンを選択' });
    },
  },
  arts: {
    'みんなのスパダリ': {
      dmgBonus: (ctx) => ctx.findHolomems('self', { tag: 'サマー' }).length * 10,
    },
  },
};
