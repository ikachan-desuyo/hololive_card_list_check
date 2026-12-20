/** ハコス・ベールズ (hBP01-074) 赤・1st */
export default {
  number: 'hBP01-074',
  ai: { roleTags: ['recycle'], synergyWith: { tags: ['EN'] }, bloomValue: ({ engine, player, holomem }) => (holomem && engine._hasBloomLevel(holomem, 'Debut') && player.archive.some((c) => c.kind === 'holomen' && (engine._hasBloomLevel(c, 'Debut') || engine._hasBloomLevel(c, '1st'))) ? 34 : 0), },
  bloomEffect: {
    name: 'ネズミアイドルがいよいよ登場！',
    *run(ctx) {
      if (!ctx.isBloomLevel(ctx.sourceHolomem?.stack?.[1], 'Debut')) return;
      const picked = yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', level: ['Debut', '1st'] },
        optional: true,
        title: '手札に戻すアーカイブの[Debut/1stホロメン]を選択（任意）',
      });
      if (picked.length > 0 && ctx.hasTag(picked[0], 'EN')) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 20 });
      }
    },
  },
};
