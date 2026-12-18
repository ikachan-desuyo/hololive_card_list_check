/** ムーナ・ホシノヴァ (hBP06-049) 青・Debut */
export default {
  number: 'hBP06-049',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['ムーナ・ホシノヴァ'] } },
  collabEffect: {
    name: '青い琥珀',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', color: '青' },
        target: { name: 'ムーナ・ホシノヴァ' },
        count: 1,
        title: '青エールを選択（エールデッキ）',
      });
    },
  },
};
