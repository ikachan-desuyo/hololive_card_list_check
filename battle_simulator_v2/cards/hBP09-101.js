/**
 * バカ！変態！うるさーい！もう知らなーい！ (hBP09-101) サポート・イベント・LIMITED
 * このカードは、自分の推しホロメンが〈常闇トワ〉でなければ使えない。
 * 相手のセンターホロメンに特殊ダメージ20を与える。
 * その後、このターンの間、自分の〈常闇トワ〉の3回目のアーツは、
 * 相手のDebut以外のバックホロメンも対象にできる。
 */
export default {
  number: 'hBP09-101',

  support: {
    canUse(ctx) {
      return ctx.nameIs(ctx.player.oshi, '常闇トワ') && !!ctx.opponent.center;
    },
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        side: 'opp',
        target: { zone: 'center' },
        select: 'unique',
        amount: 20,
      });
      ctx.addTurnModifier({
        kind: 'hbp09_101_nonDebutBack3rd',
        ownerIdx: ctx.playerIdx,
        description: 'このターン、〈常闇トワ〉の3回目のアーツは相手のDebut以外のバックも対象可',
      });
    },
  },

  ai: {
    roleTags: ['removal', 'finisher'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
    playValue: ({ opp }) => (opp.center ? 4 : 0),
  },
};
