/** 猫又おかゆ (hBP05-045) 青・2nd */
export default {
  number: 'hBP05-045',
  ai: { roleTags: ['removal', 'ramp'], synergyWith: { names: ['猫又おかゆ'], tags: ['ゲーマーズ'] } },
  auraSpecialDmgPlus(src, sourceHolomem, targetEntry, engine) {
    if (engine._zoneOf(src) !== 'center' || !engine._nameIs(src.stack[0], '猫又おかゆ')) return 0;
    if (!sourceHolomem || !engine._nameIs(sourceHolomem.stack[0], '猫又おかゆ')) return 0;
    return targetEntry.pos.zone === 'center' ? 20 : 0;
  },
  auraOshiSpecialDmgPlus(src, oshiCard, targetEntry, engine) {
    if (engine._zoneOf(src) !== 'center' || !engine._nameIs(src.stack[0], '猫又おかゆ')) return 0;
    if (!oshiCard || !engine._nameIs(oshiCard, '猫又おかゆ')) return 0;
    return targetEntry.pos.zone === 'center' ? 20 : 0;
  },
  arts: {
    '僕のコト、大好きになってみない？': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 20 });
        yield* ctx.sendCheerFromArchive({
          target: { zone: 'back', tag: 'ゲーマーズ' },
          count: 1,
          optional: true,
          title: '送るエールを選択（アーカイブ・任意）',
        });
      },
    },
  },
};
