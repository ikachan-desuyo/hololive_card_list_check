/**
 * AZKi (hBP07-065) 紫・1st・HP190
 * アーツ「盛り上がっていこう！」(30): 1ドロー後、手札1枚アーカイブ
 */
export default {
  number: 'hBP07-065',
  arts: {
    '盛り上がっていこう！': {
      *run(ctx) {
        ctx.draw(1);
        yield* ctx.payCost({ type: 'hand', count: 1, title: 'アーカイブする手札を1枚選択' });
      },
    },
  },
};
