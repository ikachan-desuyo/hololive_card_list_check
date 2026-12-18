/**
 * ベスティア・ゼータ (hBP07-017) 白・1st
 * ギフト「holoh3ro Shopping」: [センター限定]自#ID3期生Buzzコラボ時、自1人アーツ+30
 */
export default {
  number: 'hBP07-017',
  triggers: {
    *onCollab(ctx) {
      if (!ctx.inSourceZone('center')) return;
      const collab = ctx.player.collab;
      if (!collab || !collab.stack[0].buzz || !ctx.hasTag(collab.stack[0], 'ID3期生')) return;
      yield* ctx.buffHolomems({
        target: {},
        select: 'choose',
        kind: 'artsPlus',
        amount: 30,
        title: 'このターン アーツ+30するホロメンを選択',
      });
    },
  },
};
