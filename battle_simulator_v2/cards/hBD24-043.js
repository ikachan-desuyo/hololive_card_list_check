/** ラオーラ・パンテーラ (hBD24-043) 推しホロメン・白 */
export default {
  number: 'hBD24-043',
  ai: { roleTags: ['search'] },
  oshiSkill: {
    name: 'ホワイトエンハンス',
    canUse: () => true,
    aiSkip: (eng, idx) => !['center', 'collab'].some((z) => { const h = eng.state.players[idx][z]; return h && !h.rested && eng._hasColor(h, '白'); }),
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { color: '白' }, select: 'choose', kind: 'artsPlus', amount: 20, title: 'アーツ+20する白ホロメンを選択' });
    },
  },
  spOshiSkill: {
    name: 'Birthday Gift ～White～',
    canUse: () => true,
    aiSkip: (eng, idx) => !eng.state.players[idx].deck.some((c) => c?.kind === 'holomen' && eng._hasColorCard(c, '白')),
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { kind: 'holomen', color: '白' }, title: '手札に加える白ホロメンを選択' });
    },
  },
};
