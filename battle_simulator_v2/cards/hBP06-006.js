/** ムーナ・ホシノヴァ (hBP06-006) 推しホロメン */
export default {
  number: 'hBP06-006',
  ai: {
    roleTags: ['removal', 'ramp'],
    synergyWith: { tags: ['ID1期生'] },
    // IDENTIFY -AREA 15- を構えられる公開条件。手札の有無は参照しない。
    emptyCheerDeckCenterLifeRisk: 1,
  },
  onSpecialDamageDealtOshiSkill: {
    cost: 1,
    title: '推しスキル「満月の輝き」: 相手のセンター/コラボに特殊ダメージ20を与えますか？',
    // Q752: 相手のホロメン1人に特殊ダメージを与えた場合のみ使用可（2人以上同時ヒット時は不可）
    canUse: (_engine, _idx, info) => (info?.batchCount ?? 1) === 1,
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, side: 'opp', amount: 20, select: 'all' });
    },
  },
  spOshiSkill: {
    name: '双月の斉唱',
    aiSkip(engine, ownerIdx) {
      const total = engine.state.players.reduce((s, p) => s + engine._stageHolomems(p).reduce((a, h) => a + h.cheers.length, 0), 0);
      const me = engine.state.players[ownerIdx];
      return !(total >= 6 && me.cheerDeck.length > 0
        && engine._stageHolomems(me).some((h) => (h.stack[0].tags || []).includes('ID1期生')));
    },
    ai: {
      value({ engine, player }) {
        const total = engine.state.players.reduce((s, p) => s + engine._stageHolomems(p).reduce((a, h) => a + h.cheers.length, 0), 0);
        const hasId1 = engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('ID1期生'));
        if (total < 6 || player.cheerDeck.length === 0 || !hasId1) return -10;
        return Math.min(3, player.cheerDeck.length) * 14;
      },
    },
    *run(ctx) {
      const total = ctx.state.players.reduce((s, p) => s + ctx.engine._stageHolomems(p).reduce((a, h) => a + h.cheers.length, 0), 0);
      if (total < 6) return;
      yield* ctx.searchCheerDeckAndSend({
        target: { tag: 'ID1期生' },
        min: 1,
        max: 3,
        distribute: true,
        title: '公開して送るエールを選択（エールデッキ）',
      });
    },
  },
};
