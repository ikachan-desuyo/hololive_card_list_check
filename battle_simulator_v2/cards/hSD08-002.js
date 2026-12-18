/** 天音かなた (hSD08-002) 白・Debut・HP100 */
export default {
  number: 'hSD08-002',
  collabEffect: {
    name: 'ホロサマー',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 5, pick: 1, upTo: true,
        match: { kind: 'holomen', level: 'Debut', tag: 'サマー' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える #サマー Debutホロメンを選択',
      });
    },
  },
};
