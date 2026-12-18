/** バカタレサーカス (hBP05-077) サポート・イベント・LIMITED */
const NAMES = ['白上フブキ', '不知火フレア', '角巻わため', '尾丸ポルカ'];

export default {
  number: 'hBP05-077',
  ai: { roleTags: ['search'], synergyWith: { names: NAMES } },
  support: {
    canUse: (ctx) => ctx.player.hand.length - 1 <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', name: NAMES },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加えるホロメンを選択（フブキ/フレア/わため/ポルカ・好きな枚数）',
      });
    },
  },
};
