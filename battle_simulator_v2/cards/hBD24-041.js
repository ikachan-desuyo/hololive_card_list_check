/** エリザベス・ローズ・ブラッドフレイム (hBD24-041) 推しホロメン・赤 */
export default {
  number: 'hBD24-041',
  ai: { roleTags: ['search'] },
  oshiSkill: {
    name: 'レッドエンハンス',
    canUse: () => true,
    aiSkip: (eng, idx) => !['center', 'collab'].some((z) => { const h = eng.state.players[idx][z]; return h && !h.rested && eng._hasColor(h, '赤'); }),
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { color: '赤' }, select: 'choose', kind: 'artsPlus', amount: 20, title: 'アーツ+20する赤ホロメンを選択' });
    },
  },
  spOshiSkill: {
    name: 'Birthday Gift ～Red～',
    canUse: () => true,
    aiSkip: (eng, idx) => !eng.state.players[idx].deck.some((c) => c?.kind === 'holomen' && eng._hasColorCard(c, '赤')),
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { kind: 'holomen', color: '赤' }, title: '手札に加える赤ホロメンを選択' });
    },
  },
};
