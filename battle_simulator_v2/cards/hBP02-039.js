/** 沙花叉クロヱ (hBP02-039) 青・1st */
export default {
  number: 'hBP02-039',
  ai: {
    roleTags: ['draw'],
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].deck.length >= 6 ? 10 : -15),
  },
  arts: {
    'ホロックスロット': {
      *run(ctx) {
        if (ctx.player.deck.length === 0) return;
        const ok = yield ctx.confirm('デッキの上から3枚を公開しますか？（公開ホロメン1枚につきこのアーツ+20）');
        if (!ok) return;
        const seen = ctx.lookTopDeck(3);
        if (seen.length === 0) return;
        seen.forEach((c) => ctx.flashReveal?.(c));
        const holomemCount = seen.filter((c) => c.kind === 'holomen').length;
        if (holomemCount > 0) ctx.addArtBonus(holomemCount * 20, `公開ホロメン${holomemCount}枚`);
        let kept = null;
        const supports = seen.filter((c) => c.kind === 'support');
        if (supports.length > 0 && !ctx.oncePerTurnUsed('hBP02-039-gift')) {
          kept = yield ctx.chooseCard({
            cards: supports,
            title: '【ぷいぷいぷい～】公開したサポート1枚を手札に加える（アーカイブしない）',
            displayCards: seen.filter((c) => c.kind !== 'support'),
            optional: true,
            skipLabel: '手札に加えない',
          });
          if (kept) {
            ctx.markOncePerTurn('hBP02-039-gift');
            ctx.addToHand(kept, { reveal: true });
          }
        }
        const rest = ctx.player.revealed.filter((c) => seen.includes(c) && c !== kept);
        for (const c of rest) {
          ctx._unreveal(c);
          ctx.player.archive.push(c);
        }
        if (rest.length > 0) ctx.log(`${ctx.player.name}: 公開した${rest.length}枚をアーカイブした`);
        ctx.recordDeckArchive(rest.length);
      },
    },
  },
};
