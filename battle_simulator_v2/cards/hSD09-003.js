/** 宝鐘マリン (hSD09-003) 赤・1st・HP240・Buzz */
export default {
  number: 'hSD09-003',
  collabEffect: {
    name: 'みんな優勝するぞ',
    *run(ctx) {
      const count = new Set(ctx.findHolomems('self', { tag: '3期生' }).map(({ top }) => top.name)).size;
      if (count > 0) yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: count * 10 });
    },
  },
};
