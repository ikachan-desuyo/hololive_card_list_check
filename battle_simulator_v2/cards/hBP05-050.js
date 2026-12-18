/** フワワ・アビスガード (hBP05-050) 青・1st・Buzz */
export default {
  number: 'hBP05-050',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['モココ・アビスガード'], tags: ['Advent'] } },
  arts: {
    'キーボードクラッシャー': {
      dmgBonus(ctx) {
        const p = ctx.player;
        let bonus = 0;
        if ((p.artsUsedNamesThisTurn || []).includes('モココ・アビスガード')) bonus += 40;
        if (p.usedOshiSkillThisTurn && (p.oshi?.oshiSkills || []).some((s) => !s.sp && /モコちゃん！/.test(s.text || ''))) {
          bonus += 30;
        }
        return bonus;
      },
    },
  },
  triggers: {
    *onOshiSkillUsed(ctx) {
      if (!ctx.oshiSkillInfo || !/モコちゃん！/.test(ctx.oshiSkillInfo.text || '')) return;
      if (!ctx.inSourceZone('center') || ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { tag: 'Advent' },
        title: 'エールデッキの上から1枚を送る#Adventホロメンを選択',
      });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
};
