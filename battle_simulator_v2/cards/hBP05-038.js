/** モココ・アビスガード (hBP05-038) 赤・1st */
export default {
  number: 'hBP05-038',
  ai: { roleTags: ['finisher', 'ramp'], synergyWith: { names: ['フワワ・アビスガード'] } },
  arts: { 'ノーーーーーーエ！': {} },
  artsCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    return owner?.center && engine._nameIs(owner.center.stack[0], 'フワワ・アビスガード')
      ? [{ color: '無色', amount: 1 }]
      : [];
  },
  triggers: {
    *onOshiSkillUsed(ctx) {
      const info = ctx.oshiSkillInfo;
      if (!info || !info.sp || !/BAU BAU[!！]/.test(info.text || '') || !ctx.inSourceZone('collab')) return;
      yield* ctx.addTurnBuff({ target: { self: true }, select: 'all', kind: 'artsPlus', amount: 70, description: 'モココェ: BAU BAU!使用でアーツ+70' });
      if (ctx.findHolomems('self', { level: '2nd' }).length > 0) {
        yield* ctx.addTurnBuff({ target: { self: true }, select: 'all', kind: 'artsPlus', amount: 50, description: 'モココェ: 2ndがいるのでさらにアーツ+50' });
      }
    },
  },
};
