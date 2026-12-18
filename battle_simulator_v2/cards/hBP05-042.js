/** 猫又おかゆ (hBP05-042) 青・Debut */
export default {
  number: 'hBP05-042',
  ai: { roleTags: ['search'], synergyWith: { tags: ['ゲーマーズ'] } },
  collabEffect: {
    name: '一緒に入ろ～！',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '2nd', tag: 'ゲーマーズ' },
        count: 1,
        title: '手札に加える #ゲーマーズ の2ndホロメンを選択（任意）',
      });
    },
  },
};
