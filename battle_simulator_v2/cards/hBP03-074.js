/** アユンダ・リス (hBP03-074) 黄・Debut */
export default {
  number: 'hBP03-074',
  ai: { synergyWith: { names: ['アイラニ・イオフィフティーン', 'ムーナ・ホシノヴァ'] } },
  arts: {
    '繋がる願い': {
      dmgBonus(ctx) {
        let bonus = 0;
        const stage = ctx.holomems('self');
        if (stage.some((e) => ctx.nameIs(e.top, 'アイラニ・イオフィフティーン'))) bonus += 10;
        if (stage.some((e) => ctx.nameIs(e.top, 'ムーナ・ホシノヴァ'))) bonus += 10;
        return bonus;
      },
    },
  },
};
