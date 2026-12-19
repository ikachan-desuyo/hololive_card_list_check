/**
 * 一伊那尓栖 (hBP08-070) 紫・1st・HP180
 * コラボエフェクト「イナ・イマジネーション」: デッキから〈Takodachi〉1枚サーチ
 * アーツ「私の生涯の友人」(30): 相手推しと異なる色の相手ホロメン1人につき、自#Myth 1人のHP10回復
 */
export default {
  number: 'hBP08-070',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 55 : 0) },
  collabEffect: {
    name: 'イナ・イマジネーション',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { name: 'Takodachi' },
        count: 1,
        title: '手札に加える〈Takodachi〉を選択',
      });
    },
  },
  arts: {
    '私の生涯の友人': {
      *run(ctx) {
        const count = ctx.findHolomems('opp', { diffColorFrom: 'oppOshi' }).length;
        if (count <= 0) return;
        yield* ctx.healTargets({
          target: { tag: 'Myth' }, amount: 10, count: 1, times: count,
          title: 'HP10回復する #Myth ホロメンを選択',
        });
      },
    },
  },
};
