/** ムーナ・ホシノヴァ (hBP01-090) 青・1st */
export default {
  number: 'hBP01-090',
  ai: { roleTags: ['ramp'] },
  bloomEffect: {
    name: 'ラピスラズリ',
    *run(ctx) {
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', color: ['緑', '青'] },
        title: 'エールデッキから送る[緑エールか青エール]を選択',
      });
    },
  },
};
