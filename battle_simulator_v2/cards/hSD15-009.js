/** 儒烏風亭らでん (hSD15-009) 緑・2nd・HP170 */
export default {
  number: 'hSD15-009',
  ai: { bloomValue: ({ player, holomem }) => (player.center === holomem ? 24 : 0) },
  bloomEffect: {
    name: 'ザ・破天荒',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      yield* ctx.addTurnBuff({ select: 'self', kind: 'artsPlus', amount: 20, description: 'このターン、このホロメンのアーツ+20' });
    },
  },
};
