/**
 * 角巻わため (hBP07-012) 白・1st・HP190
 * ブルームエフェクト「わたビーーーーーーーム！！！！！！」: 相手センターかコラボに特殊30、その後相手1ドロー
 * アーツ「わたキャノンもだ！」(20): 1ドロー
 */
export default {
  number: 'hBP07-012',
  ai: { bloomValue: 40 },
  bloomEffect: {
    name: 'わたビーーーーーーーム！！！！！！',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        amount: 30,
        title: '特殊ダメージ30を与える相手ホロメンを選択（センターかコラボ）',
      });
      ctx.draw(1, { side: 'opp' });
    },
  },
  arts: {
    'わたキャノンもだ！': {
      *run(ctx) { ctx.draw(1); },
    },
  },
};
