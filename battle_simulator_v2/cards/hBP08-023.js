/**
 * セシリア・イマーグリーン (hBP08-023) 緑・1st・HP150
 * ブルームエフェクト「一緒に居てくれる時間」: 自身をお休み可→お休み#Justice 2+なら自1人HP50回復
 */
export default {
  number: 'hBP08-023',
  ai: { bloomValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => h.rested && (h.stack[0].tags || []).includes('Justice')) && engine._stageHolomems(player).some((h) => h.damage > 0) ? 30 : 0) },
  bloomEffect: {
    name: '一緒に居てくれる時間',
    *run(ctx) {
      const self = ctx.sourceHolomem;
      if (self && !self.rested) {
        if (yield ctx.confirm('このホロメンをお休みさせる？（一緒に居てくれる時間）', 'お休みさせる', 'お休みさせない')) {
          self.rested = true;
          ctx.log(`${self.stack[0].name} をお休みさせた`);
        }
      }
      if (ctx.findHolomems('self', { rested: true, tag: 'Justice' }).length < 2) return;
      yield* ctx.healTargets({
        target: {}, amount: 50,
        title: 'HP50回復する自分のホロメンを選択（一緒に居てくれる時間）',
      });
    },
  },
};
