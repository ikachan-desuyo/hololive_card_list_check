/** 火威青 (hBP05-051) 青・1st */
export default {
  number: 'hBP05-051',
  ai: { roleTags: ['search', 'ramp'], synergyWith: { tags: ['お酒'] } },
  bloomEffect: {
    name: '僕の目だけ見て',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3,
        pick: 1,
        upTo: true,
        match: { kind: 'holomen', tag: 'お酒' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #お酒 のホロメンを選択（任意）',
      });
    },
  },
  arts: {
    'シャンパンシャンパン！': {
      *run(ctx) {
        if (ctx.findHolomems('self', { tag: 'お酒' }).length < 3) return;
        yield* ctx.sendCheerFromArchive({
          target: { zone: 'back', tag: 'お酒' },
          count: 1,
          optional: true,
          title: '送るエールを選択（アーカイブ・任意）',
        });
      },
    },
  },
};
