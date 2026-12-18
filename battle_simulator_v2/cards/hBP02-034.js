/** 百鬼あやめ (hBP02-034) 赤・1st・Buzz */
export default {
  number: 'hBP02-034',
  ai: { roleTags: ['removal'] },
  arts: {
    'オーガニックショット': {
      *run(ctx) {
        if (!ctx.hasAttachment(ctx.sourceHolomem, { supportType: ['ツール', 'マスコット'] })) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          amount: 30,
          title: '特殊ダメージ30を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
