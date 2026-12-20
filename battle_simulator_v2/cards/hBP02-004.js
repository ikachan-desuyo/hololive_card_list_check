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
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    ai: {
      value: ({ player }) => (!player.usedSpOshiSkillThisGame && player.holoPower.length < 4 && player.hand.length >= 4 ? -10 : 20),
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
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      return p.hand.length === 0 && !p.archive.some((c) => c.kind === 'holomen');
    },
    ai: {
      value({ player }) {
        const archHol = player.archive.filter((c) => c.kind === 'holomen').length;
        if (player.hand.length === 0 && archHol === 0) return -10;
        if (player.deck.length < player.hand.length) return -10;
        return (player.hand.length <= 2 || archHol >= 4) ? 26 : -6;
      },
    },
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
