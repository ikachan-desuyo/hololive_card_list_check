/** 星街すいせい (hYS01-004) 推しホロメン・青 */
export default {
  number: 'hYS01-004',
  ai: { roleTags: ['removal'] },
  oshiSkill: {
    name: 'ブルーバトン',
    canUse: () => true,
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].collab; return !c || c.rested || !eng._hasColor(c, '青'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'collab', color: '青' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の青コラボホロメンのアーツ+20' });
    },
  },
  onSpecialDamageDealtOshiSkill: {
    cost: 1,
    sp: true,
    title: 'SP推しスキル「バックショット」: ダメージを与えた相手バックへ特殊ダメージ50？（ホロパワー-1 / ゲームに1回）',
    canUse: (eng, _idx, info) => !!info?.source && !!info?.target && eng._zoneOf(info.target) === 'back',
    *run(ctx) {
      const target = ctx.specialDealt?.target;
      if (!target || ctx.engine._zoneOf(target) !== 'back') return;
      yield* ctx.dealSpecialDamageTo({ target: { only: [target] }, amount: 50, title: '特殊ダメージ50を与える相手のバックホロメンを選択' });
    },
  },
  onDamageDealtOshiSkills: [
    {
      cost: 1,
      sp: true,
      title: 'SP推しスキル「バックショット」: ダメージを与えた相手バックへ特殊ダメージ50？（ホロパワー-1 / ゲームに1回）',
      canUse: (_eng, _idx, info) => !!info.sourceHolomem && (info.dealtList || []).some((d) => d.zone === 'back'),
      *run(ctx) {
        const dealtBacks = (ctx.attackInfo.dealtList || []).filter((d) => d.zone === 'back').map((d) => d.target);
        if (dealtBacks.length === 0) return;
        yield* ctx.dealSpecialDamageTo({ target: { only: dealtBacks }, amount: 50, title: '特殊ダメージ50を与える相手のバックホロメンを選択' });
      },
    },
  ],
};
