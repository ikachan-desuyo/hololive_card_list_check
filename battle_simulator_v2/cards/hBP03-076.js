/** アユンダ・リス (hBP03-076) 黄・1st */
export default {
  number: 'hBP03-076',
  ai: { roleTags: ['ramp'] },
  bloomEffect: {
    name: 'いやっほー！ みんな元気？',
    *run(ctx) {
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', color: ['緑', '黄'] },
        title: '送る[緑エールか黄エール]を選択（エールデッキ）',
      });
    },
  },
};
