/** 博衣こより (hSD01-015) 無色・Spot・HP50 */
export default {
  number: 'hSD01-015',
  collabEffect: {
    name: 'SoAzKo',
    *run(ctx) {
      const center = ctx.player.center;
      if (!center) return;
      const isSora = ctx.nameIs(center.stack[0], 'ときのそら');
      const isAZKi = ctx.nameIs(center.stack[0], 'AZKi');
      // 別名カード（SorAZ 等）は両条件を満たすため独立して判定する
      if (isSora) ctx.draw(1);
      if (isAZKi) ctx.sendCheerFromCheerDeckTop(center);
      if (!isSora && !isAZKi) ctx.log('〈ときのそら〉〈AZKi〉とのコラボではないため発動しない');
    },
  },
};
