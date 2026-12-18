/**
 * セシリア・イマーグリーン (hBP08-027) 緑・2nd・HP210
 * ブルームエフェクト「絡繰のラプソディー」: 自お休み#Justice 1人につきアーカイブのエール1枚を自身へ
 * アーツ「翠嵐のシュトルム」(200): 自お休み#Justice 1人につき1ドロー→自身お休み
 */
const RESTING_JUSTICE = { rested: true, tag: 'Justice' };

export default {
  number: 'hBP08-027',
  ai: {
    bloomValue({ engine, player }) {
      const resting = engine._stageHolomems(player).filter(
        (h) => h.rested && (h.stack[0].tags || []).includes('Justice')).length;
      const cheers = player.archive.filter((c) => c.kind === 'cheer').length;
      return 18 + Math.min(resting, cheers) * 14;
    },
  },
  bloomEffect: {
    name: '絡繰のラプソディー',
    *run(ctx) {
      const n = ctx.findHolomems('self', RESTING_JUSTICE).length;
      if (n === 0) return;
      yield* ctx.sendCheerFromArchive({
        target: { self: true }, count: n, singleTarget: true,
        title: 'アーカイブから送るエールを選択',
      });
    },
  },
  arts: {
    '翠嵐のシュトルム': {
      *run(ctx) {
        const n = ctx.findHolomems('self', RESTING_JUSTICE).length;
        if (n > 0) ctx.draw(n);
        if (ctx.sourceHolomem) {
          ctx.sourceHolomem.rested = true;
          ctx.log(`${ctx.sourceHolomem.stack[0].name} をお休みさせた`);
        }
      },
    },
  },
};
