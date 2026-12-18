/** 森カリオペ (hBP02-059) 紫・2nd */
export default {
  number: 'hBP02-059',
  ai: { roleTags: ['search', 'finisher'], synergyWith: { tags: ['Myth'] } },
  bloomEffect: {
    name: 'Soul Voice',
    *run(ctx) {
      // Q265: 無条件のデッキサーチのため、デッキが1枚以上あれば必ず1枚選んで公開・アーカイブする
      if (ctx.player.deck.length > 0) {
        const card = yield ctx.chooseCard({
          cards: [...ctx.player.deck],
          title: 'デッキから公開してアーカイブするカードを選択（必須）',
          optional: false,
          displayCards: [...ctx.player.deck],
        });
        if (card) {
          ctx.removeFromDeck(card);
          ctx.flashReveal(card);
          ctx.player.archive.push(card);
          ctx.recordDeckArchive(1);
          ctx.log(`${ctx.player.name}: ${card.name} をデッキから公開しアーカイブ`);
        }
      }
      ctx.shuffleDeck();
    },
  },
  arts: {
    'Featuring Myth': {
      dmgBonus(ctx) {
        const n = ctx.countCards('archive', { kind: 'holomen', tag: 'Myth' });
        return (n >= 4 ? 40 : 0) + (n >= 8 ? 40 : 0);
      },
    },
  },
};
