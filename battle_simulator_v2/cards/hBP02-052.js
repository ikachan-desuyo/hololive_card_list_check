/** クレイジー・オリー (hBP02-052) 紫・1st */
export default {
  number: 'hBP02-052',
  ai: { roleTags: ['draw'] },
  bloomEffect: {
    name: '真実一路',
    *run(ctx) { ctx.draw(1); },
  },
  arts: {
    '正義の名の下に、儂は': {
      dmgBonus(ctx) {
        const hasNonPurple = (ctx.sourceHolomem?.cheers || []).some((c) =>
          [...ctx.cheerEffectiveColors(ctx.sourceHolomem, c)].some((col) => col && col !== '紫' && col !== '無色'));
        return hasNonPurple ? 20 : 0;
      },
    },
  },
};
