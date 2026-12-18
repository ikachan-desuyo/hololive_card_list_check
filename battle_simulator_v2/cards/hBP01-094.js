/** オーロ・クロニー (hBP01-094) 青・1st */
export default {
  number: 'hBP01-094',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['Promise'] } },
  bloomEffect: {
    name: 'クロにちは！',
    *run(ctx) {
      const colorSource = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.hasTag(e.top, 'Promise'),
        title: '同色のエールを公開する基準にする #Promise ホロメンを選択',
      });
      if (!colorSource) { ctx.shuffleCheerDeck(); return; }
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', sameColorAs: colorSource },
        target: { tag: 'Promise' },
        title: 'エールデッキから基準ホロメンと同色のエールを選択',
      });
    },
  },
};
