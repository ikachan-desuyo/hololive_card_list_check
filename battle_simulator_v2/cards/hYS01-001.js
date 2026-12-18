/** 七詩ムメイ (hYS01-001) 推しホロメン・白 */
export default {
  number: 'hYS01-001',
  ai: { roleTags: ['wall'] },
  oshiSkill: {
    name: 'ホワイトバトン',
    canUse: () => true,
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].collab; return !c || c.rested || !eng._hasColor(c, '白'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'collab', color: '白' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の白コラボホロメンのアーツ+20' });
    },
  },
  onDamageOshiSkill: {
    cost: 1,
    sp: true,
    title: 'SP推しスキル「クイックガード」: 受けるダメージ-20しますか？',
    canUse: (eng, defIdx, target) => eng.state.turnPlayer !== defIdx && !!(target && eng._hasColor(target, '白')),
    reduce: () => 20,
  },
};
