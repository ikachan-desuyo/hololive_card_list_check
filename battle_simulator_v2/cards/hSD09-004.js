/** 宝鐘マリン (hSD09-004) 赤・2nd・HP200 */
export default {
  number: 'hSD09-004',
  arts: {
    '3期生の絆': {
      *run(ctx) {
        if (ctx.findHolomems('self', { tag: '3期生', excludeName: '宝鐘マリン' }).length > 0) ctx.draw(1);
      },
    },
    'キミたちと水平線の向こう側へ': {
      *run(ctx) {
        const count = new Set(ctx.findHolomems('self', { tag: '3期生' }).map(({ top }) => top.name)).size;
        if (count > 0) yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, select: 'all', amount: count * 10 });
      },
    },
  },
};
