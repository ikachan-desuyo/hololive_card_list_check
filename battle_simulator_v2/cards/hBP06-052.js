/** ムーナ・ホシノヴァ (hBP06-052) 青・1st・Buzz */
export default {
  number: 'hBP06-052',
  ai: { roleTags: ['removal', 'finisher'], synergyWith: { names: ['ムーナ・ホシノヴァ'] } },
  arts: {
    '下弦の月': {
      dmgBonus: (ctx) => ctx.nameIs(ctx.player.oshi, 'ムーナ・ホシノヴァ') && (ctx.sourceHolomem?.cheers.length || 0) >= 4 ? 60 : 0,
      *onDamageDealt(ctx) {
        const targets = (ctx.attackInfo?.dealtList || []).map((d) => d.target).filter((t) => t && ctx.engine._zoneOf(t) != null);
        if (targets.length === 0 || !(yield ctx.confirm('「新月」: 与えた相手に、受けているダメージと同じ数値の特殊ダメージを与える？'))) return;
        for (const t of targets) {
          if (ctx.engine._zoneOf(t) != null && t.damage > 0) yield* ctx.dealSpecialDamage({ holomem: t, top: t.stack[0] }, t.damage);
        }
      },
    },
  },
};
