/** ネリッサ・レイヴンクロフト (hBP05-061) 紫・2nd */
export default {
  number: 'hBP05-061',
  ai: { roleTags: ['draw', 'finisher'], synergyWith: { tags: ['歌'] } },
  triggers: {
    *onOpponentDown(ctx) { ctx.draw(2); },
  },
  arts: {
    'Unleashed Charm': {
      *run(ctx) {
        for (let i = 0; i < 3; i++) {
          if (ctx.player.hand.length === 0) break;
          const card = yield ctx.chooseCard({
            cards: [...ctx.player.hand],
            title: `アーカイブする手札を選択（${i + 1}/3・任意）`,
            optional: true,
            skipLabel: 'これ以上アーカイブしない',
          });
          if (!card) break;
          yield* ctx.archiveHandCard(card);
          yield* ctx.addTurnBuff({
            target: { tag: '歌' },
            select: 'choose',
            kind: 'artsPlus',
            amount: 20,
            title: 'このターン アーツ+20する #歌 ホロメンを選択',
          });
        }
      },
    },
  },
};
