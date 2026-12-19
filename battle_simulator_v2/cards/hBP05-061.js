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
        if (ctx.player.hand.length === 0) return;
        const toArchive = yield ctx.chooseCards({
          cards: [...ctx.player.hand],
          min: 0,
          max: Math.min(3, ctx.player.hand.length),
          title: 'アーカイブする手札を選択（1～3枚・任意）',
          intent: 'discard',
        });
        if (!toArchive || toArchive.length === 0) return;
        let archived = 0;
        for (const card of toArchive) {
          if (!ctx.player.hand.includes(card)) continue;
          yield* ctx.archiveHandCard(card);
          if (!ctx.player.hand.includes(card)) archived++;
        }
        for (let i = 0; i < archived; i++) {
          yield* ctx.addTurnBuff({
            target: { tag: '歌' },
            select: 'choose',
            kind: 'artsPlus',
            amount: 20,
            title: `このターン アーツ+20する #歌 ホロメンを選択（${i + 1}/${archived}）`,
          });
        }
      },
    },
  },
};
