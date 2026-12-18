/** ムーナ・ホシノヴァ (hBP06-051) 青・1st */
export default {
  number: 'hBP06-051',
  ai: { roleTags: ['draw'], synergyWith: { names: ['ムーナ・ホシノヴァ'] } },
  arts: {
    '親愛の情': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, 'ムーナ・ホシノヴァ')) return;
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          count: 1,
          optional: true,
          title: 'このホロメンのエール1枚をアーカイブしてデッキを1枚引きますか？',
        });
        if (paid.paid) ctx.draw(1);
      },
    },
  },
};
