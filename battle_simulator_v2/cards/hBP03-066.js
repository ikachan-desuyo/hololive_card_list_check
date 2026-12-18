/** 戌神ころね (hBP03-066) 黄・2nd */
export default {
  number: 'hBP03-066',
  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['戌神ころね'] },
    confirmValue: () => 8,
  },
  arts: {
    '最凶天災': {
      *run(ctx) {
        const t = ctx.artTarget;
        if (!t || !ctx.isBloomLevel(t, '2nd')) return;
        const paid = yield* ctx.payCost({
          type: 'stackedLower',
          match: { level: '1st' },
          count: 1,
          optional: true,
          title: '重なっている1stホロメン1枚をアーカイブしてこのアーツ+50しますか？',
        });
        if (!paid.paid) return;
        ctx.addArtBonus(50, '重なっている1stホロメンをアーカイブ');
      },
    },
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      if (ctx.holomems('self', { name: '戌神ころね' }).length === 0) return;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.nameIs(e.top, '戌神ころね'),
        title: 'エールデッキの上から1枚を送る〈戌神ころね〉を選択',
      });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
};
