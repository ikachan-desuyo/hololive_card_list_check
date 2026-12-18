/**
 * 一伊那尓栖 (hBP08-073) 紫・2nd・HP210
 * コラボエフェクト「お行儀よくしてね？」: 相手2人を全色扱いにする
 */
export default {
  number: 'hBP08-073',
  ai: { collabValue: () => 45 },
  collabEffect: {
    name: 'お行儀よくしてね？',
    *run(ctx) {
      yield* ctx.buffHolomems({
        side: 'opp', target: {}, select: 'choose', count: 2,
        kind: 'treatedAllColors', amount: 0,
        title: 'すべての色として扱う相手ホロメンを選ぶ',
        description: 'このターン、すべての色を持つホロメンとして扱う',
      });
    },
  },
};
