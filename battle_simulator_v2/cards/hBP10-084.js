/** 虎金妃笑虎 2nd（hBP10-084 / Q799-802 非重複） */
function isYellowCheer(eng, h, idx, cheer) {
  return !cheer || eng._cheerEffectiveColors(h, cheer, idx).has('黄');
}

export default {
  number: 'hBP10-084',
  // ギフト: 自分を虎だと思ってる成人女性 (自パフォ中、自センター〈虎金妃笑虎〉の黄エールは2枚扱い・非重複)
  cheerCountMultiplier(holomem, eng, idx, cheer) {
    if (eng.state.step !== 'performance' || eng.state.turnPlayer !== idx) return 1;
    if (eng.state.players[idx].center !== holomem) return 1;
    if (!eng._nameIs(holomem.stack[0], '虎金妃笑虎')) return 1;
    return isYellowCheer(eng, holomem, idx, cheer) ? 2 : 1;
  },
  // バックにいる場合もセンターの〈虎金妃笑虎〉へ適用する
  triggers: {
    onPerformanceStepStart(ctx) {
      if (ctx.state.turnPlayer !== ctx.playerIdx) return;
      const src = ctx.sourceHolomem;
      const selfIdx = ctx.playerIdx;
      const eng = ctx.engine;
      ctx.addTurnModifier({
        duration: 'turn',
        kind: 'cheerCountMultiplier',
        multiplier: 2,
        color: '黄',
        ownerIdx: selfIdx,
        match: (h) => {
          const p = eng.state.players[selfIdx];
          return eng.state.step === 'performance'
            && eng.state.turnPlayer === selfIdx
            && eng._stageHolomems(p).includes(src)
            && p.center === h
            && eng._nameIs(h.stack[0], '虎金妃笑虎');
        },
        description: '自分を虎だと思ってる成人女性（黄エール2枚扱い）',
      });
    },
  },
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['虎金妃笑虎'], tags: ['FLOW', 'GLOW'] } },
};
