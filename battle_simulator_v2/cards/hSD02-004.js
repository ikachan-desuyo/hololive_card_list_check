/** 百鬼あやめ (hSD02-004) 赤・Debut・HP60 */
export default {
  number: 'hSD02-004',
  ai: { collabValue: ({ engine, player, holomem }) => (player.center && (holomem?.attachments || []).some((a) => engine._nameIs(a, 'ぽよ余')) ? 20 : 0) },
  collabEffect: {
    name: 'あやめのひととせ',
    *run(ctx) {
      if (!ctx.hasAttachment(ctx.sourceHolomem, { name: 'ぽよ余' })) return;
      yield* ctx.addTurnBuff({ target: { zone: 'center' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターン、自分のセンターホロメンのアーツ+20' });
    },
  },
};
