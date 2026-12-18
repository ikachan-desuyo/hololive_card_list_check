/** アーニャ・メルフィッサ (hBD24-030) 推しホロメン・黄 */
export default {
  number: 'hBD24-030',
  ai: { roleTags: ['search'] },
  oshiSkill: {
    name: 'イエローエンハンス',
    canUse: () => true,
    aiSkip: (eng, idx) => !['center', 'collab'].some((z) => { const h = eng.state.players[idx][z]; return h && !h.rested && eng._hasColor(h, '黄'); }),
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { color: '黄' }, select: 'choose', kind: 'artsPlus', amount: 20, title: 'アーツ+20する黄ホロメンを選択' });
    },
  },
  spOshiSkill: {
    name: 'Birthday Gift ～Yellow～',
    canUse: () => true,
    aiSkip: (eng, idx) => !eng.state.players[idx].deck.some((c) => c?.kind === 'holomen' && eng._hasColorCard(c, '黄')),
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { kind: 'holomen', color: '黄' }, title: '手札に加える黄ホロメンを選択' });
    },
  },
};
