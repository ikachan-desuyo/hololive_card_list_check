/** 魔法少女ルーナ (hBP02-071) 無色・Spot */
export default {
  number: 'hBP02-071',
  ai: { roleTags: ['ramp'] },
  collabEffect: {
    name: '甘～い幸せ、おすそわけ！',
    *run(ctx) {
      yield* ctx.rollDiceFlow({
        optional: true,
        title: 'サイコロを1回振りますか？',
        branches: [{
          test: (v) => v % 2 === 1,
          *run(c) {
            yield* c.searchCheerDeckAndSend({
              match: { kind: 'cheer', color: ['紫', '黄'] },
              target: { zone: 'back' },
              title: 'エールデッキから送る[紫エールか黄エール]を選択',
            });
          },
        }],
      });
    },
  },
};
