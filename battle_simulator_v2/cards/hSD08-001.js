/** 天音かなた (hSD08-001) 推しホロメン・白 */
export default {
  number: 'hSD08-001',
  ai: { roleTags: ['wall'] },
  onDamageOshiSkill: {
    cost: 1,
    sp: true,
    title: 'SP推しスキル「クイックガード」: 受けるダメージ-20しますか？',
    canUse: (eng, defIdx, target) => eng.state.turnPlayer !== defIdx && !!(target && eng._hasColor(target, '白')),
    reduce: () => 20,
  },
  oshiSkill: {
    name: 'ホワイトマイク',
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].center; return !c || c.rested || !eng._hasColor(c, '白'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center', color: '白' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の白センターホロメンのアーツ+20' });
    },
  },
};
