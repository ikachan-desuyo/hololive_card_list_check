/** こぼ・かなえる (hBP05-048) 青・1st */
export default {
  number: 'hBP05-048',
  ai: { roleTags: ['removal'] },
  collabEffect: {
    name: '幼馴染のドキドキ膝枕',
    *run(ctx) { yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, side: 'opp', amount: 10, count: 2 }); },
  },
  arts: {
    'キミが元気になれるように': {
      *run(ctx) { yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, side: 'opp', amount: 10, count: 2 }); },
    },
  },
};
