/** 鷹嶺ルイ (hSD06-009) 赤・Debut・HP80 */
export default {
  number: 'hSD06-009',
  arts: {
    '頼れる女幹部': {
      *run(ctx) {
        yield* ctx.recoverArchiveToHand({
          match: { kind: 'holomen', level: 'Debut', tag: '秘密結社holoX' },
          count: 1, optional: true,
          title: 'アーカイブから手札に戻す #秘密結社holoX Debutホロメンを選択',
        });
      },
    },
  },
};
