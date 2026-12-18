/** SorAZセレブレーション (hBP05-080) サポート・イベント・LIMITED */
export default {
  number: 'hBP05-080',
  ai: { roleTags: ['draw', 'search'] },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0,
    *run(ctx) {
      ctx.draw(2);
      yield* ctx.lookTopDeckAndPick({
        count: 5,
        pick: 1,
        upTo: true,
        match: { kind: 'holomen', level: '1st' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える1stホロメンを選択（任意）',
      });
    },
  },
};
