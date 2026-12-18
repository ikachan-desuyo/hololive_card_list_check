/** 角巻わため (hBP05-072) 黄・1st・Buzz */
export default {
  number: 'hBP05-072',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['角巻わため'] } },
  arts: {
    '君と色違いのリュック': {
      *run(ctx) {
        if (!ctx.inSourceZone('center') || ctx.sourceHolomem.cheers.length < 4) return;
        const targets = [ctx.sourceHolomem, ...(ctx.player.collab ? [ctx.player.collab] : [])];
        yield* ctx.addTurnBuff({
          target: { only: targets },
          select: 'all',
          kind: 'artsPlus',
          amount: 50,
          description: 'このターン、このホロメンとコラボのアーツ+50',
        });
      },
    },
    'わためと海辺デート': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '角巻わため') || ctx.player.cheerDeck.length === 0) return;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: { name: '角巻わため' },
          title: 'エールデッキの上から1枚を送る〈角巻わため〉を選択（任意）',
          optional: true,
        });
        if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
      },
    },
  },
};
