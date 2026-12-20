/**
 * ムーナ・ホシノヴァ (hBP09-061) ホロメン・青・1st (HP: 180)
 * コラボエフェクト「月の女神」:
 *   自分の推しホロメンが〈ムーナ・ホシノヴァ〉なら、自分のエールデッキの上から1枚をこのホロメンに送る。
 * アーツ「月影照らす道標」(青青青 80):
 *   このホロメンのエール2枚を自分の#ID1期生を持つバックホロメン1人に付け替える。
 */
export default {
  number: 'hBP09-061',

  collabEffect: {
    name: '月の女神',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, 'ムーナ・ホシノヴァ')) return;
      if (ctx.sourceHolomem) ctx.sendCheersFromCheerDeckTop(ctx.sourceHolomem, { count: 1 });
    },
  },

  arts: {
    '月影照らす道標': {
      *run(ctx) {
        yield* ctx.moveCheers({
          from: { self: true },
          to: { zone: 'back', tag: 'ID1期生' },
          count: 2,
          singleTarget: true,
          optional: false,
          title: '#ID1期生バックホロメン1人に付け替えるエールを選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['ムーナ・ホシノヴァ'], tags: ['ID1期生'] },
    collabValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, 'ムーナ・ホシノヴァ') && player.cheerDeck.length > 0 ? 32 : 0),
  },
};
