/** ロボ子さん (hBP03-059) 紫・1st */
export default {
  number: 'hBP03-059',
  ai: { roleTags: ['search'], synergyWith: { tags: ['0期生'] } },
  bloomEffect: {
    name: 'PONしたらその分',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3,
        pick: 1,
        upTo: true,
        match: { kind: 'holomen', tag: '0期生' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #0期生 ホロメンを選択（任意）',
      });
    },
  },
};
