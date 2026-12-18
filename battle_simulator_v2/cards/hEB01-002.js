/**
 * 宝鐘マリン (hEB01-002) 推しホロメン・青 ライフ5
 *
 * 推しステージスキル「魔性の再演」:
 *   自分のパフォーマンスステップが開始する時、自分のコラボホロメンがいるなら、
 *   自分のこのターンにBloomしたセンターの〈宝鐘マリン〉を、
 *   自分の手札の青ホロメンを使ってもう1回Bloomできる。（5.28.1）
 * 推しスキル「Uh～ 刺激的すぎたかナ～？」[ホロパワー:-2][ターンに1回]:
 *   相手のDebut以外のバックホロメン1人に特殊ダメージ50を与える。
 *   その後、自分のセンターホロメンに重なっているホロメンが3枚以上あるなら、
 *   相手のDebut以外のバックホロメン1人に特殊ダメージ50を与える。
 */
export default {
  number: 'hEB01-002',
  oshiStageSkill: {
    name: '魔性の再演',
    *onPerformanceStepStart(ctx) {
      if (ctx.playerIdx !== ctx.state.turnPlayer) return;
      const p = ctx.player;
      if (!p.collab || !p.center) return;
      if (p.center.bloomedTurn !== ctx.state.turn) return;
      if (!ctx.nameIs(p.center.stack[0], '宝鐘マリン')) return;
      yield* ctx.bloomFromZone({
        from: 'hand',
        target: { only: [p.center] },
        match: { kind: 'holomen', color: '青' },
        ignorePlacedThisTurn: true,
        ignoreBloomedThisTurn: true,
        optional: true,
        title: '魔性の再演: もう1回Bloomさせる手札の青ホロメンを選択',
      });
    },
  },
  oshiSkill: {
    name: 'Uh～ 刺激的すぎたかナ～？',
    canUse: () => true,
    aiSkip(engine, ownerIdx) {
      const opp = engine.state.players[1 - ownerIdx];
      return !opp.back.some((h) => !engine._hasBloomLevel(h, 'Debut'));
    },
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        side: 'opp',
        target: { zone: 'back', not: { level: 'Debut' } },
        count: 1,
        amount: 50,
      });
      const center = ctx.player.center;
      if (center && (center.stack.length - 1) >= 3) {
        yield* ctx.dealSpecialDamageTo({
          side: 'opp',
          target: { zone: 'back', not: { level: 'Debut' } },
          count: 1,
          amount: 50,
        });
      }
    },
  },
  ai: {
    roleTags: ['removal', 'comboPiece'],
    synergyWith: { names: ['宝鐘マリン'] },
  },
};
