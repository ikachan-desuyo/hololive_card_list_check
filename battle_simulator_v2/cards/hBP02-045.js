/** 紫咲シオン (hBP02-045) 紫・1st */
export default {
  number: 'hBP02-045',
  ai: { roleTags: ['search'] },
  bloomEffect: {
    name: '久しぶりの全体ライブーっ！！',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3,
        pick: 1,
        upTo: true,
        match: { kind: 'holomen', color: ['青', '紫'] },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える青/紫ホロメンを選択',
        skipLabel: '加えない',
      });
    },
  },
};
