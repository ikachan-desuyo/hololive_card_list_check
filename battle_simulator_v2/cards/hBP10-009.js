/** 獅白ぼたん 1st（hBP10-009） */
export default {
  number: 'hBP10-009',
  bloomEffect: {
    name: 'スキあり！',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      yield* ctx.dealSpecialDamageTo({ side: 'opp', target: { zone: 'center' }, amount: 30, select: 'unique' });
    },
  },
  arts: {
    'ガードクラッシュ！': {
      dmgBonus: (ctx) => ((ctx.player.artsUsedCountThisTurn || 0) === 3 ? 30 : 0),
    },
  },
  ai: { roleTags: ['removal', 'comboPiece'], synergyWith: { names: ['獅白ぼたん'] }, bloomValue: ({ player, holomem, opp }) => (player.center === holomem && opp.center ? 32 : 0), },
};
