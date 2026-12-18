/** ロボ子さん (hBP06-063) 紫・1st */
export default {
  number: 'hBP06-063',
  ai: { roleTags: ['removal', 'draw'], synergyWith: { names: ['ロボ子さん', 'ろぼさー'] } },
  bloomEffect: {
    name: 'プリンとお子様オムライス',
    *run(ctx) {
      if (ctx.findHolomems('self', { hasAttachment: { name: 'ろぼさー' } }).length === 0) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 20, select: 'unique' });
    },
  },
  arts: {
    'んーーーおいしい[๑´ڡ`๑]♡': {
      *run(ctx) {
        if (ctx.nameIs(ctx.player.oshi, 'ロボ子さん')) ctx.draw(1);
      },
    },
  },
};
