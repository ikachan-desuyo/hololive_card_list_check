/** エリザベス・ローズ・ブラッドフレイム (hSD13-006) 赤・1st・HP150 */
export default {
  number: 'hSD13-006',
  bloomEffect: {
    name: 'Bring It On!',
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { tag: 'Justice' }, select: 'choose', kind: 'artsPlus', amount: 20, title: 'このターン アーツ+20する #Justice ホロメンを選択' });
    },
  },
};
