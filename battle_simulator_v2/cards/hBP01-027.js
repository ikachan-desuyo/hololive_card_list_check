/** ベスティア・ゼータ (hBP01-027) 白・1st・Buzz */
export default {
  number: 'hBP01-027',
  arts: {
    'アクセスコード:ID': {
      dmgBonus(ctx) {
        return ctx.holomems('self', { zone: 'center', tag: 'ID' }).length > 0 ? 50 : 0;
      },
    },
  },
  onDamageReceivedReact: {
    title: 'V.7: サイコロを振って奇数ならそのダメージを受けない？',
    yesLabel: 'サイコロを振る',
    canUse(engine, info) {
      if (!engine._nameIs(info.reactor?.stack[0], 'ベスティア・ゼータ')) return false;
      if (engine._zoneOf(info.reactor) !== 'collab') return false;
      if (info.dmg <= 0) return false;
      const key = `hBP01-027:v7:${info.reactor?.uid ?? 'default'}`;
      return !engine.state.modifiers.some(
        (m) => m.kind === 'oncePerTurnUsed' && m.key === key && m.ownerIdx === info.defIdx);
    },
    apply(engine, info) {
      const key = `hBP01-027:v7:${info.reactor?.uid ?? 'default'}`;
      engine.state.modifiers.push({ duration: 'turn', kind: 'oncePerTurnUsed', key, ownerIdx: info.defIdx });
      const v = engine._rollDieFor(info.defIdx);
      const negated = v % 2 === 1;
      engine.log(`V.7: サイコロ ${v} → ${negated ? 'そのダメージを受けない' : 'ダメージはそのまま'}`);
      return negated ? 0 : info.dmg;
    },
  },
};
