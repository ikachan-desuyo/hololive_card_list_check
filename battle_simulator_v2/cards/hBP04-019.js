/** ラオーラ・パンテーラ (hBP04-019) 白・2nd */
export default {
  number: 'hBP04-019',
  ai: { roleTags: ['search', 'finisher'], synergyWith: { tags: ['絵'] } },
  collabEffect: {
    name: '只今、情報収集中',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3,
        pick: 1,
        upTo: true,
        match: { kind: 'holomen', tag: '絵' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #絵 のホロメンを選択（任意）',
      });
    },
  },
  arts: {
    'Art Streamer': {
      dmgBonus: (ctx) => ctx.inSourceZone('collab') && ctx.player.center && ctx.hasTag(ctx.player.center.stack[0], '絵') ? 80 : 0,
    },
  },
};
