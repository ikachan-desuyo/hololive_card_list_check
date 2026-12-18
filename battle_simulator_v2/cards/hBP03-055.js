/** 常闇トワ (hBP03-055) 紫・1st */
export default {
  number: 'hBP03-055',
  ai: { roleTags: ['removal'], synergyWith: { tags: ['歌'] } },
  arts: {
    'てんQ': {
      *run(ctx) {
        if (ctx.holomems('self', { zone: 'back', tag: '歌' }).length === 0) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 20 });
      },
    },
  },
};
