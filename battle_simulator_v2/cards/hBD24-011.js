/** ネリッサ・レイヴンクロフト (hBD24-011) 推しホロメン・紫 */
export default {
  number: 'hBD24-011',
  ai: { roleTags: ['search'] },
  oshiSkill: {
    name: 'パープルエンハンス',
    canUse: () => true,
    aiSkip: (eng, idx) => !['center', 'collab'].some((z) => { const h = eng.state.players[idx][z]; return h && !h.rested && eng._hasColor(h, '紫'); }),
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { color: '紫' }, select: 'choose', kind: 'artsPlus', amount: 20, title: 'アーツ+20する紫ホロメンを選択' });
    },
  },
  spOshiSkill: {
    name: 'Birthday Gift ～Purple～',
    canUse: () => true,
    aiSkip: (eng, idx) => !eng.state.players[idx].deck.some((c) => c?.kind === 'holomen' && eng._hasColorCard(c, '紫')),
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { kind: 'holomen', color: '紫' }, title: '手札に加える紫ホロメンを選択' });
    },
  },
};
