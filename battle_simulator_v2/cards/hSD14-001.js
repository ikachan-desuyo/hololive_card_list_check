/** 白上フブキ (hSD14-001) 推しホロメン・白 */
export default {
  number: 'hSD14-001',
  ai: { roleTags: ['search'] },
  oshiSkill: {
    name: 'みんな一緒にいくぞぉおっ',
    aiSkip: (eng, idx) => !eng._stageHolomems(eng.state.players[idx]).some((h) => eng._nameIs(h.stack[0], '白上フブキ') && h.attachments.some((a) => a.supportType === 'マスコット')),
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { name: '白上フブキ', hasAttachment: { supportType: 'マスコット' } },
        select: 'choose', kind: 'artsPlus', amount: 20,
        title: 'アーツ+20する〈白上フブキ〉（マスコット付き）を選択',
      });
    },
  },
  spOshiSkill: {
    name: 'マスコッツ、アッセンブル!!',
    aiSkip: (eng, idx) => eng.state.players[idx].deck.length === 0,
    ai: { value: ({ player }) => (player.deck.length > 0 ? 28 : -10) },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'マスコット' }, min: 1, max: 2,
        title: '手札に加えるマスコットを選択（1～2枚）',
      });
    },
  },
};
