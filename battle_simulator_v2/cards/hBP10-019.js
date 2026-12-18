/** 轟はじめ 2nd（hBP10-019） */
function ensureBatonDiscount(ctx) {
  if (ctx.state.turnPlayer !== ctx.playerIdx) return;
  const src = ctx.sourceHolomem;
  const selfIdx = ctx.playerIdx;
  const eng = ctx.engine;
  const already = ctx.state.modifiers.some(
    (m) => m.kind === 'batonCostDelta' && m._srcUid === src?.uid && m.ownerIdx === selfIdx,
  );
  if (already) return;
  ctx.addTurnModifier({
    duration: 'turn',
    kind: 'batonCostDelta',
    color: '無色',
    delta: -2,
    ownerIdx: selfIdx,
    _srcUid: src?.uid,
    match: (h) => {
      const p = eng.state.players[selfIdx];
      return eng._stageHolomems(p).includes(src) && p.center === h;
    },
    description: '走れ、青春の稲妻！（センターバトン無色-2）',
  });
}

export default {
  number: 'hBP10-019',
  // ギフト: 走れ、青春の稲妻！ (自分のターンの間、自分のセンターのバトンタッチ必要無色-2)
  // NOTE: bloom() は onEnter を発火しないため bloomEffect でも同ターン適用を保証する
  bloomEffect: {
    name: '走れ、青春の稲妻！',
    *run(ctx) {
      ensureBatonDiscount(ctx);
    },
  },
  triggers: {
    onMainStepStart: ensureBatonDiscount,
    onEnter: ensureBatonDiscount,
  },
  arts: {
    'あふれる青春パワー': {
      *onDownDealt(ctx) {
        const dealtList = ctx.attackInfo?.dealtList || [];
        const hit = dealtList.find((d) => d.target === ctx.downedInfo?.holomem);
        const dmg = hit ? hit.dealt : dealtList.reduce((s, d) => s + d.dealt, 0);
        if (dmg >= 300) ctx.millToHoloPower(4);
      },
    },
  },
  ai: { roleTags: ['finisher', 'ramp'], synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] } },
};
