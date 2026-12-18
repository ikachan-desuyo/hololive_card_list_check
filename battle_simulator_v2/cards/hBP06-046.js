/** 鷹嶺ルイ (hBP06-046) 赤・2nd */
export default {
  number: 'hBP06-046',
  ai: { roleTags: ['removal', 'finisher'], synergyWith: { names: ['鷹嶺ルイ'], numbers: ['hBP01-005'] } },
  auraArtsPlus(src, target, engine) {
    if (src !== target) return 0;
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    return owner?.spOshiSkillUsedInfo?.oshiNumber === 'hBP01-005' ? 20 : 0;
  },
  arts: {
    '永久不滅の絆': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '鷹嶺ルイ')) return;
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 2,
          optional: true,
          title: '手札2枚をアーカイブして特殊ダメージ50を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 50,
          title: '特殊ダメージ50を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
