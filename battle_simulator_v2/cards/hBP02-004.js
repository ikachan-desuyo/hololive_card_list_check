/** 沙花叉クロヱ (hBP02-004) 推しホロメン・青 */
export default {
  number: 'hBP02-004',
  ai: { roleTags: ['draw', 'recycle'], synergyWith: { names: ['沙花叉クロヱ'] } },
  oshiSkill: {
    name: 'ぽえぽえぽえ～',
    canUse(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !!p.center && engine._nameIs(p.center.stack[0], '沙花叉クロヱ');
    },
    *run(ctx) {
      const seen = ctx.lookTopDeck(3);
      if (seen.length === 0) return;
      seen.forEach((c) => ctx.flashReveal?.(c));
      const toDeck = yield ctx.confirm(
        `デッキの上から見た${seen.length}枚をどうする？`,
        'デッキの上に戻す',
        'すべてアーカイブする');
      if (toDeck) {
        const ordered = yield* ctx.orderCardsFlow(seen, 'デッキの上に戻す順番');
        ctx.deckToTop(ordered);
        ctx.log(`${ordered.length}枚をデッキの上に戻した`);
      } else {
        for (const c of seen) {
          ctx._unreveal(c);
          ctx.player.archive.push(c);
        }
        ctx.log(`${seen.length}枚をアーカイブした`);
        ctx.recordDeckArchive(seen.length);
      }
    },
  },
  spOshiSkill: {
    name: '人生リセットボタン',
    *run(ctx) {
      const handCount = ctx.player.hand.length;
      ctx.returnHandToDeck();
      const archiveHolomems = ctx.player.archive.filter((c) => c.kind === 'holomen');
      for (const c of archiveHolomems) {
        ctx.removeFromArchive(c);
        ctx.player.deck.push(c);
      }
      if (archiveHolomems.length > 0) ctx.log(`アーカイブのホロメン${archiveHolomems.length}枚をデッキに戻した`);
      ctx.shuffleDeck();
      if (handCount > 0) ctx.draw(handCount);
    },
  },
};
