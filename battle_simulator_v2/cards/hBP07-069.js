/**
 * AZKi (hBP07-069) 紫・2nd・HP220
 * アーツ「君と新たな開拓の地へ」(140): 2ドロー
 * アーツ「紡いだ軌跡 すべてに捧ぐ歌」(200): 推し〈AZKi〉ならホロパワー上4枚アーカイブ可→アーカイブに〈フロンティアスピリット〉4枚なら相手ライフ-1
 */
export default {
  number: 'hBP07-069',
  arts: {
    '君と新たな開拓の地へ': {
      *run(ctx) { ctx.draw(2); },
    },
    '紡いだ軌跡 すべてに捧ぐ歌': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'AZKi')) return;
        const condMet = ctx.countCards('archive', { name: 'フロンティアスピリット' }) >= 4;
        const paid = yield* ctx.payCost({
          type: 'holoPower', count: 4, optional: true,
          condMet,
          costReward: { reduceOppLife: 1 },
          title: 'ホロパワーの上から4枚をアーカイブしますか？（アーカイブに〈フロンティアスピリット〉が4枚あれば相手のライフ-1）',
        });
        if (!paid.paid) return;
        const fsCount = ctx.countCards('archive', { name: 'フロンティアスピリット' });
        if (fsCount >= 4) {
          ctx.reduceOpponentLife(1);
          ctx.log(`相手のライフ-1（アーカイブの〈フロンティアスピリット〉${fsCount}枚）`);
        }
      },
    },
  },
};
