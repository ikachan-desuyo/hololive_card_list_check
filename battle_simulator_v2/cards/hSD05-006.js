/** 轟はじめ (hSD05-006) 白・1st・HP100 */
export default {
  number: 'hSD05-006',
  arts: {
    'ありあとりゃあすっ': {
      dmgBonus(ctx) {
        const names = new Set(ctx.findHolomems('self', { tag: 'ReGLOSS' }).map(({ top }) => top.name));
        return names.size >= 3 ? 20 : 0;
      },
    },
  },
};
