/** 常闇トワ (hBP03-056) 紫・2nd */
export default {
  number: 'hBP03-056',
  ai: { roleTags: ['removal'], synergyWith: { tags: ['歌'] } },
  arts: {
    '私を縛る固定概念を壊せ': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          amount: 30,
          title: '特殊ダメージ30を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
    'Break your ×××': {
      *run(ctx) {
        const counted = Math.min(4, ctx.holomems('self', { zone: 'back', tag: '歌' }).length);
        if (counted <= 0) return;
        const amount = counted * 20;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          amount,
          title: `特殊ダメージ${amount}を与える相手ホロメンを選択（センターかコラボ）`,
        });
      },
    },
  },
};
