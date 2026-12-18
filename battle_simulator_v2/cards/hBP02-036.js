/** 沙花叉クロヱ (hBP02-036) 青・Debut */
export default {
  number: 'hBP02-036',
  ai: { roleTags: ['search'], synergyWith: { tags: ['秘密結社holoX'] } },
  collabEffect: {
    name: '掃除屋でインターン',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3,
        pick: 1,
        upTo: true,
        match: { kind: 'holomen', level: '2nd', tag: '秘密結社holoX' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '#秘密結社holoX を持つ2ndホロメン1枚を手札に加える',
        skipLabel: '手札に加えない',
      });
    },
  },
  arts: { '吐いて捨てるような現実を！': {} },
};
