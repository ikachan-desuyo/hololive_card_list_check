/** 古石ビジュー (hSD12-009) 紫・1st・HP130 */
export default {
  number: 'hSD12-009',
  bloomEffect: {
    name: '賑やかな家族',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3, pick: 1, upTo: true,
        match: { kind: 'holomen', tag: 'Advent' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加える #Advent ホロメンを選択',
      });
    },
  },
};
