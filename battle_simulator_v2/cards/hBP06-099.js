/** ゆび (hBP06-099) サポート・ツール */
export default {
  number: 'hBP06-099',
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['戌神ころね'] } },
  attached: { artsPlus: () => 10 },
  triggers: {
    *onAttach(ctx) {
      if (ctx.fromZone !== 'hand') return;
      if (!ctx.sourceHolomem || !ctx.nameIs(ctx.sourceHolomem.stack[0], '戌神ころね')) return;
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', name: '戌神ころね' },
        count: 1,
        optional: true,
        title: '手札に戻す〈戌神ころね〉を選択（任意）',
      });
    },
  },
};
