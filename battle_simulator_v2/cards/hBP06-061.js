/** ロボ子さん (hBP06-061) 紫・Debut */
export default {
  number: 'hBP06-061',
  ai: { roleTags: ['removal'], synergyWith: { names: ['ろぼさー'] } },
  arts: {
    'ボクと過ごす甘いひと時': {
      *run(ctx) {
        if (!ctx.hasAttachment(ctx.sourceHolomem, { name: 'ろぼさー' })) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 20, select: 'unique' });
      },
    },
  },
};
