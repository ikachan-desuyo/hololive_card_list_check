/**
 * ハコス・ベールズ (hBP09-050) ホロメン・赤・2nd (HP: 200)
 * コラボエフェクト「大空警察国際部代表」:
 *   自分の推しホロメンが〈大空スバル〉なら、相手のバックホロメン1人を選ぶ。
 *   選んだホロメンと相手のコラボホロメンを交代させる。
 *   相手のコラボホロメンがいないなら、かわりに、選んだホロメンをコラボポジションに移動させる。
 * アーツ「ネズミの大捕り物」(無無無 100+):
 *   自分のステージの〈大空スバル〉1人につき、このアーツ+20。
 */
export default {
  number: 'hBP09-050',

  collabEffect: {
    name: '大空警察国際部代表',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '大空スバル')) return;
      yield* ctx.swapStage('opp', { zone: 'back' }, { zone: 'collab' }, {
        allowMoveIfEmpty: true,
        title: 'コラボと交代/移動させる相手のバックホロメンを選択',
      });
    },
  },

  arts: {
    'ネズミの大捕り物': {
      dmgBonus(ctx) {
        return ctx.findHolomems('self', { name: '大空スバル' }).length * 20;
      },
    },
  },

  ai: {
    roleTags: ['disrupt', 'finisher'],
    synergyWith: { names: ['大空スバル', 'ハコス・ベールズ'], tags: ['Promise'] },
    collabValue: ({ engine, player, opp }) => (player.oshi && engine._nameIs(player.oshi, '大空スバル') && opp.back.length > 0 ? 28 : 0),
  },
};
