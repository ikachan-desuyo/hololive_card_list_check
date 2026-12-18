/** さくらみこ (hSD16-001) 推しホロメン・赤 */
const has35P = (eng, h) => h.attachments.some((a) => eng._nameIs(a, '35P'));

export default {
  number: 'hSD16-001',
  ai: { roleTags: ['draw'] },
  oshiSkill: {
    name: '35Pこっちこっちー',
    aiSkip: (eng, idx) => !eng._stageHolomems(eng.state.players[idx]).some((h) => has35P(eng, h)),
    *run(ctx) {
      if (ctx.engine._stageHolomems(ctx.player).some((h) => has35P(ctx.engine, h))) ctx.draw(1);
    },
  },
  spOshiSkill: {
    name: '35Pいくぞー！',
    aiSkip: (eng, idx) => !eng._stageHolomems(eng.state.players[idx]).some((h) => eng._nameIs(h.stack[0], 'さくらみこ') && h.attachments.some((a) => a.supportType === 'ファン')),
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { name: 'さくらみこ', hasAttachment: { supportType: 'ファン' } },
        select: 'choose', kind: 'artsPlus', amount: 50,
        title: 'アーツ+50する〈さくらみこ〉（ファンが付いている）を選択',
      });
    },
  },
};
