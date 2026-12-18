/** 百鬼あやめ (hSD02-007) 赤・1st・HP120 */
export default {
  number: 'hSD02-007',
  bloomEffect: {
    name: 'どーっちどっち♪',
    *run(ctx) {
      if (!ctx.isBloomLevel(ctx.sourceHolomem?.stack[1], 'Debut')) return;
      yield* ctx.lookTopDeckAndPick({ count: 2, pick: 1, upTo: false, dest: 'hand', rest: 'archive', title: '【どーっちどっち♪】公開して手札に加えるカードを選択' });
    },
  },
};
