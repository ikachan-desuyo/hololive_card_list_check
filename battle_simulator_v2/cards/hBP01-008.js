/** こぼ・かなえる (hBP01-008) 推しホロメン・青 */
export default {
  number: 'hBP01-008',
  ai: { roleTags: ['removal', 'ramp'], synergyWith: { tags: ['ID'] } },
  onCheerArchivedOshiSkill: {
    cost: 1,
    title: '推しスキル「レイン・シャーマニズム」: 相手のホロメン1人に特殊ダメージ20を与えますか？',
    canUse(engine, ownerIdx, info) {
      return !!info.source && engine._hasColor(info.source, '青');
    },
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        target: {},
        amount: 20,
        title: '特殊ダメージ20を与える相手のホロメンを選択',
      });
    },
  },
  spOshiSkill: {
    name: '雨乞い',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !p.archive.some((c) => c.kind === 'cheer')
        || !engine._stageHolomems(p).some((h) => (h.stack[0].tags || []).includes('ID'));
    },
    ai: {
      value({ engine, player }) {
        const cheerCnt = player.archive.filter((c) => c.kind === 'cheer').length;
        const hasId = engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('ID'));
        if (cheerCnt === 0 || !hasId) return -10;
        return 18 + Math.min(5, cheerCnt) * 10;
      },
    },
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { tag: 'ID' },
        min: 1,
        max: 5,
        distribute: true,
        title: '#IDホロメンに送るエールをアーカイブから選択',
      });
    },
  },
};
