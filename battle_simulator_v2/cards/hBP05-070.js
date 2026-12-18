/** 白上フブキ (hBP05-070) 黄・2nd */
const ATTACH_TYPES = ['ツール', 'マスコット', 'ファン'];

export default {
  number: 'hBP05-070',
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['白上フブキ'], tags: ["白上'sキャラクター"] } },
  arts: {
    'フブキカフェにようこそ': {
      *run(ctx) {
        const avail = ctx.countCards('archive', { supportType: ['マスコット', 'ファン'], tag: "白上'sキャラクター" });
        if (avail === 0) return;
        yield* ctx.recoverArchiveToAttach({
          match: { supportType: ['マスコット', 'ファン'], tag: "白上'sキャラクター" },
          min: 0,
          max: avail,
          distribute: true,
          optional: true,
          triggerAttach: false,
          title: '付ける[マスコット/ファン]を選択（アーカイブ・任意）',
        });
      },
    },
    '国王兼喫茶経営者': {
      dmgBonus(ctx) {
        const oshi = ctx.player.oshi;
        if (!oshi || (!ctx.nameIs(oshi, '白上フブキ') && !ctx.engine._hasColorCard(oshi, '黄'))) return 0;
        const count = ctx.holomems('self').reduce(
          (s, e) => s + e.holomem.attachments.filter((a) => ATTACH_TYPES.includes(a.supportType)).length, 0,
        );
        return count >= 4 ? 100 : 0;
      },
    },
  },
};
