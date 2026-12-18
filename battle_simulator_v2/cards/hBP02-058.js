/** 森カリオペ (hBP02-058) 紫・1st */
export default {
  number: 'hBP02-058',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['森カリオペの鎌', 'Death-sensei'] } },
  bloomEffect: {
    name: "What's up?",
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { name: ['森カリオペの鎌', 'Death-sensei'] },
        optional: true,
        title: '手札に戻すカードを選択（森カリオペの鎌 か Death-sensei）',
      });
    },
  },
  arts: {
    'Dead Beat': {
      dmgBonus(ctx) {
        return ctx.hasAttachment(ctx.sourceHolomem, { supportType: ['ツール', 'マスコット'] }) ? 30 : 0;
      },
    },
  },
};
