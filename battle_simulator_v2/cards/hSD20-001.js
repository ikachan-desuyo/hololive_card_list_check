/**
 * 百灯キョーコ (hSD20-001) 推しホロメン・赤 ライフ5
 *
 * 推しステージスキル「広がる情熱」:
 *   自分のホロメンがコラボした時、自分のセンターが〈百灯キョーコ〉なら、
 *   自分のエールデッキの上から1枚を自分のコラボホロメンに送る。（Q753-754 同時誘発任意順）
 * 推しスキル「ヒーローポリス疾走！」[ホロパワー:-3][ターンに1回]:
 *   相手のDebut以外の[センターホロメンとコラボホロメン]に、
 *   自分のステージのエール1枚につき、特殊ダメージ10を与える。
 */
export default {
  number: 'hSD20-001',
  oshiStageSkill: {
    name: '広がる情熱',
    *onCollab(ctx) {
      const p = ctx.player;
      if (!p.center || !ctx.nameIs(p.center.stack[0], '百灯キョーコ')) return;
      if (!p.collab) return;
      ctx.sendCheerFromCheerDeckTop(p.collab);
    },
  },
  oshiSkill: {
    name: 'ヒーローポリス疾走！',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      const opp = engine.state.players[1 - ownerIdx];
      const totalCheers = engine._stageHolomems(p).reduce(
        (sum, h) => sum + (engine._cheerCountValue ? engine._cheerCountValue(h, ownerIdx) : h.cheers.length),
        0,
      );
      if (totalCheers <= 0) return true;
      return ![opp.center, opp.collab].some((h) => h && !engine._hasBloomLevel(h, 'Debut'));
    },
    *run(ctx) {
      const totalCheers = ctx.holomems('self').reduce(
        (sum, e) => sum + (ctx.engine._cheerCountValue ? ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx) : e.holomem.cheers.length),
        0,
      );
      if (totalCheers <= 0) return;
      yield* ctx.dealSpecialDamageTo({
        side: 'opp',
        target: { zone: ['center', 'collab'], not: { level: 'Debut' } },
        select: 'all',
        amount: totalCheers * 10,
      });
    },
  },
  ai: {
    roleTags: ['ramp', 'removal'],
    synergyWith: { names: ['百灯キョーコ'], tags: ['アソビ★まわり隊！'] },
  },
};
