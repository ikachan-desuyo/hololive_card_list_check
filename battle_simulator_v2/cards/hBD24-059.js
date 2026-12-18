/** アイラニ・イオフィフティーン (hBD24-059) 推しホロメン・緑 */
export default {
  number: 'hBD24-059',
  ai: { roleTags: ['search'] },
  oshiSkill: {
    name: 'グリーンエンハンス',
    canUse: () => true,
    aiSkip: (eng, idx) => !['center', 'collab'].some((z) => { const h = eng.state.players[idx][z]; return h && !h.rested && eng._hasColor(h, '緑'); }),
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { color: '緑' }, select: 'choose', kind: 'artsPlus', amount: 20, title: 'アーツ+20する緑ホロメンを選択' });
    },
  },
  spOshiSkill: {
    name: 'Birthday Gift ～Green～',
    canUse: () => true,
    aiSkip: (eng, idx) => !eng.state.players[idx].deck.some((c) => c?.kind === 'holomen' && eng._hasColorCard(c, '緑')),
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { kind: 'holomen', color: '緑' }, title: '手札に加える緑ホロメンを選択' });
    },
  },
};
