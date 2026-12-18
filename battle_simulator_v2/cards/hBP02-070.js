/** 魔法少女かなた (hBP02-070) 無色・Spot */
export default {
  number: 'hBP02-070',
  ai: { roleTags: ['ramp'] },
  collabEffect: {
    name: 'この手を差し伸べ、つかんで握る！',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを振りますか？',
        branches: [{
          test: (v) => v % 2 === 1,
          *run(c) {
            yield* c.searchCheerDeckAndSend({
              match: { kind: 'cheer', color: ['白', '緑'] },
              target: { zone: 'back' },
              title: '送る[白エールか緑エール]を選択（エールデッキ）',
            });
          },
        }],
      });
    },
  },
};
