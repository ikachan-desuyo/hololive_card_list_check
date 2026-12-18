/** 魔法少女みこ (hBP02-069) 無色・Spot */
export default {
  number: 'hBP02-069',
  ai: { roleTags: ['ramp'] },
  collabEffect: {
    name: 'みんなの願いを咲かせる祈り！',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを振りますか？',
        branches: [{
          test: (v) => v % 2 === 1,
          *run(c) {
            yield* c.searchCheerDeckAndSend({
              match: { kind: 'cheer', color: ['赤', '青'] },
              target: { zone: 'back' },
              title: '送る[赤エールか青エール]を選択（エールデッキ）',
            });
          },
        }],
      });
    },
  },
};
