/** ネリッサ・レイヴンクロフト (hBP02-065) 紫・Debut */
export default {
  number: 'hBP02-065',
  arts: {
    'Hiya darlings!': {
      dmgBonus(ctx) {
        return ctx.cheerCountOfColor(ctx.sourceHolomem, '赤') > 0 ? 10 : 0;
      },
    },
  },
};
