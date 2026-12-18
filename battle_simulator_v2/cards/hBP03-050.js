/** FUWAMOCO (hBP03-050) 青赤・1st */
export default {
  number: 'hBP03-050',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['Advent'] } },
  arts: {
    '魔界乃番犬シスターズ': {
      *run(ctx) {
        yield* ctx.searchCheerDeckAndSend({
          match: { kind: 'cheer', color: ['赤', '青'] },
          target: { tag: 'Advent' },
          title: 'エールデッキから送る[赤エールか青エール]を選択',
        });
      },
    },
  },
};
