/**
 * AZKi (hBP07-066) 紫・1st・HP170
 * コラボエフェクト「仮想世界の伴走する歌姫」: 自1人HP30回復→自1人アーツ+10
 */
export default {
  number: 'hBP07-066',
  ai: { collabValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => h.damage > 0) ? 40 : 18) },
  collabEffect: {
    name: '仮想世界の伴走する歌姫',
    *run(ctx) {
      yield* ctx.healTargets({ target: {}, amount: 30, title: 'HP30回復するホロメンを選択' });
      yield* ctx.buffHolomems({
        target: {}, select: 'choose', kind: 'artsPlus', amount: 10,
        title: 'このターン アーツ+10するホロメンを選択',
      });
    },
  },
};
