/** さくらみこ (hPR-001) 無色・Spot・HP50 */
export default {
  number: 'hPR-001',
  collabEffect: {
    name: '誰かの芽吹きになれたら',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        branches: [{
          test: (v) => v % 2 === 1,
          *run(c) {
            yield* c.searchCheerDeckAndSend({
              match: { kind: 'cheer', color: ['赤', '青'] },
              target: { zone: 'back' }, count: 1,
              title: '送る[赤エールか青エール]を選択（エールデッキ）',
            });
          },
        }],
      });
    },
  },
};
