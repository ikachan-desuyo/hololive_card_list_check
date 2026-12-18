/** フトイヌ (hBP03-102) サポート・マスコット */
export default {
  number: 'hBP03-102',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['戌神ころね'] } },
  attached: { artsPlus() { return 10; } },
  triggers: {
    *onCollab(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0] || !ctx.nameIs(ctx.sourceHolomem.stack[0], '戌神ころね')) return;
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer', color: '黄' },
        target: { self: true },
        optional: true,
        title: 'このホロメンに送る黄エールをアーカイブから選択',
      });
    },
  },
};
