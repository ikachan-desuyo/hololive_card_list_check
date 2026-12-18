/** 作業用パソコン (hBP04-090) サポート・アイテム・LIMITED */
export default {
  number: 'hBP04-090',
  ai: { roleTags: ['search'] },
  support: {
    canUse: (ctx) => ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0,
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        specs: [
          { match: { kind: 'holomen' }, title: '手札に加えるホロメンを選択（任意）' },
          { match: { supportType: ['ツール', 'マスコット', 'ファン'] }, title: '手札に加える[ツール/マスコット/ファン]を選択（任意）' },
        ],
        upTo: true,
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
      });
    },
  },
};
