/** 癒月ちょこ (hSD04-007) 紫・1st・HP110 */
export default {
  number: 'hSD04-007',
  bloomEffect: {
    name: 'ちょっこーん！',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({ match: { supportType: 'イベント', limited: false }, count: 1, optional: true, title: 'アーカイブのLIMITED以外のイベント1枚を手札に戻す' });
    },
  },
  arts: {
    '大好き！ちゅっ♡': {
      *run(ctx) {
        yield* ctx.healTargets({ target: { zone: 'back' }, amount: 20, count: 1, title: 'HP20回復するバックホロメンを選択' });
      },
    },
  },
};
