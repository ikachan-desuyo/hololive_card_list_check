/** 桃鈴ねね (hBP04-086) 黄・2nd */
export default {
  number: 'hBP04-086',
  ai: { roleTags: ['finisher'] },
  arts: {
    'ギラギラパワー': {
      dmgBonus: (ctx) => Math.min(ctx.countCards('archive', { kind: 'cheer' }), 5) * 20,
    },
  },
};
