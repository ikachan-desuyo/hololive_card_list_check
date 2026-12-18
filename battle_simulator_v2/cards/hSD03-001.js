/** 猫又おかゆ (hSD03-001) 推しホロメン・青 */
export default {
  number: 'hSD03-001',
  ai: { roleTags: ['removal'] },
  oshiSkill: {
    name: 'ブルーマイク',
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].center; return !c || c.rested || !eng._hasColor(c, '青'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center', color: '青' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の青センターホロメンのアーツ+20' });
    },
  },
  onDamageDealtOshiSkills: [
    {
      cost: 1,
      sp: true,
      title: 'SP推しスキル「バックショット」: 相手のバックホロメン1人に特殊ダメージ50を与えますか？',
      canUse: (eng, _idx, info) => (info.dealtList || []).some((d) => d.zone === 'back'),
      *run(ctx) {
        const dealtBacks = (ctx.attackInfo.dealtList || []).filter((d) => d.zone === 'back').map((d) => d.target);
        if (dealtBacks.length === 0) return;
        yield* ctx.dealSpecialDamageTo({ target: { only: dealtBacks }, amount: 50, title: '特殊ダメージ50を与える相手のバックホロメンを選択' });
      },
    },
  ],
};
