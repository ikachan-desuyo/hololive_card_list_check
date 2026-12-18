/** スーパーパソコン (hBP03-085) サポート・アイテム・LIMITED */
export default {
  number: 'hBP03-085',
  ai: {
    roleTags: ['search', 'draw'],
    supportValue() { return 14; },
  },
  support: {
    canUse(ctx) {
      return ctx.player.deck.length > 0;
    },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        specs: [
          { match: { kind: 'holomen', level: 'Debut' }, title: '公開して手札に加えるDebutホロメンを選択' },
          { match: { kind: 'holomen', level: '1st' }, title: '公開して手札に加える1stホロメンを選択' },
        ],
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        upTo: true,
      });
    },
  },
};
