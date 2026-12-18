/** 尾丸ポルカ (hBP05-032) 赤・1st */
export default {
  number: 'hBP05-032',
  ai: { roleTags: ['removal'] },
  bloomEffect: {
    name: 'ポルカとのなんでもない休日',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, side: 'opp', amount: 20, select: 'unique' });
    },
  },
  arts: {
    '朝のポルカ ※若干のフィクション': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 1,
          optional: true,
          title: '手札1枚をアーカイブして特殊ダメージ10を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 10,
          title: '特殊ダメージ10を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
