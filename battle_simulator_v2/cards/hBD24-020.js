/** フワワ・アビスガード (hBD24-020) 推しホロメン・青 */
export default {
  number: 'hBD24-020',
  ai: { roleTags: ['search'] },
  oshiSkill: {
    name: 'ブルーエンハンス',
    canUse: () => true,
    aiSkip: (eng, idx) => !['center', 'collab'].some((z) => { const h = eng.state.players[idx][z]; return h && !h.rested && eng._hasColor(h, '青'); }),
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { color: '青' }, select: 'choose', kind: 'artsPlus', amount: 20, title: 'アーツ+20する青ホロメンを選択' });
    },
  },
  spOshiSkill: {
    name: 'Birthday Gift ～Blue～',
    canUse: () => true,
    aiSkip: (eng, idx) => !eng.state.players[idx].deck.some((c) => c?.kind === 'holomen' && eng._hasColorCard(c, '青')),
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { kind: 'holomen', color: '青' }, title: '手札に加える青ホロメンを選択' });
    },
  },
};
