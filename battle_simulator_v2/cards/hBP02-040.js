/** 沙花叉クロヱ (hBP02-040) 青・2nd */
export default {
  number: 'hBP02-040',
  ai: {
    roleTags: ['finisher'],
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].deck.length >= 6 ? 12 : -15),
  },
  arts: {
    'ホロックスロット': {
      *run(ctx) {
        if (ctx.player.deck.length === 0) return;
        const ok = yield ctx.confirm('デッキの上から3枚を公開しますか？（公開したホロメン1枚につきアーツ+20）');
        if (!ok) return;
        const seen = ctx.lookTopDeck(3);
        if (seen.length === 0) return;
        const holomems = seen.filter((c) => c.kind === 'holomen');
        if (holomems.length > 0) ctx.addArtBonus(holomems.length * 20, `公開したホロメン${holomems.length}枚`);
        const GIFT_KEY = 'hBP02-040:最高に激アツ';
        if (!ctx.oncePerTurnUsed(GIFT_KEY) && seen.length === 3 && holomems.length === 3) {
          const level = holomems[0].bloomLevel;
          if (holomems.every((c) => c.bloomLevel === level)) {
            ctx.markOncePerTurn(GIFT_KEY);
            ctx.reduceOpponentLife(1);
            ctx.log(`《最高に激アツ～》公開した3枚が同じBloomレベル（${level}）のホロメン → 相手のライフ-1`);
          }
        }
        const rest = ctx.player.revealed.filter((c) => seen.includes(c));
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
