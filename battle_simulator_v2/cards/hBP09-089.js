/**
 * アユンダ・リス (hBP09-089) ホロメン・黄・1st (HP: 150)
 * ブルームエフェクト「この情熱が私達！」:
 *   自分のステージに[緑と青と黄]エールがあるなら、自分の#ID1期生を持つホロメン1人を選ぶ。
 *   このターンの間、選んだホロメンのアーツ+30。
 * アーツ「世界に響く美声」(黄無 50):
 *   自分の推しホロメンの色が緑か青か黄なら、自分のエールデッキの上から1枚を
 *   自分の#ID1期生を持つホロメンに送る。
 */
export default {
  number: 'hBP09-089',

  bloomEffect: {
    name: 'この情熱が私達！',
    *run(ctx) {
      const stageColors = ctx.ownStageCheerColors();
      if (!['緑', '青', '黄'].every((col) => stageColors.includes(col))) return;
      yield* ctx.addTurnBuff({
        target: { tag: 'ID1期生' },
        select: 'choose',
        count: 1,
        kind: 'artsPlus',
        amount: 30,
        description: 'この情熱が私達！（#ID1期生アーツ+30）',
        title: 'このターン、アーツ+30する#ID1期生を持つホロメンを選択',
      });
    },
  },

  arts: {
    '世界に響く美声': {
      *run(ctx) {
        const oshi = ctx.player.oshi;
        if (!oshi || !['緑', '青', '黄'].some((col) => ctx.engine._hasColorCard(oshi, col))) return;
        if (ctx.player.cheerDeck.length === 0) return;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: { tag: 'ID1期生' },
          title: 'エールを送る#ID1期生を持つホロメンを選択',
        });
        if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'finisher'],
    synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] },
    bloomValue: ({ engine, idx }) => { const cols = engine._effectContext(idx).ownStageCheerColors(); return ['緑', '青', '黄'].every((c) => cols.includes(c)) ? 34 : 0; },
  },
};
