/** 儒烏風亭らでん (hSD15-007) 緑・1st・HP130 */
export default {
  number: 'hSD15-007',
  collabEffect: {
    name: '旅の前日',
    *run(ctx) {
      yield* ctx.revealTopDeckAndProcess({ count: 1, useRevealBonus: false, dest: 'archive' });
      yield* ctx.recoverArchiveToStage({
        match: { kind: 'holomen', level: 'Debut' },
        count: 1, optional: true, triggerEnter: true,
        title: 'ステージに出すDebutホロメンをアーカイブから選択',
      });
    },
  },
};
