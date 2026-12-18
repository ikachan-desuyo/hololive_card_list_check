/** 大神ミオ (hBP02-026) 緑・1st */
export default {
  number: 'hBP02-026',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['ゲーマーズ'] } },
  bloomEffect: {
    name: 'アイドルとして成長した姿',
    *run(ctx) {
      const colorSource = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.hasTag(e.top, 'ゲーマーズ'),
        title: '同色のエールを公開する基準にする #ゲーマーズ ホロメンを選択',
      });
      if (!colorSource) { ctx.shuffleCheerDeck(); return; }
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', sameColorAs: colorSource },
        title: 'エールデッキから基準ホロメンと同色のエールを選択',
      });
    },
  },
};
