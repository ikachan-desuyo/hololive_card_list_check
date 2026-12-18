/** ネリッサ・レイヴンクロフト (hBP05-059) 紫・1st */
export default {
  number: 'hBP05-059',
  ai: { roleTags: ['draw'], synergyWith: { names: ['ネリッサ・レイヴンクロフト'] } },
  arts: {
    'ワンアンドオンリー': {
      *run(ctx) {
        if (ctx.nameIs(ctx.player.oshi, 'ネリッサ・レイヴンクロフト')) ctx.draw(1);
      },
    },
  },
};
