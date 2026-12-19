/**
 * 鷹嶺ルイ (hBP08-005) 推しホロメン・紫・ライフ5
 * 推しステージスキル「もう金曜だねルイ姉」: ターン終了時、センター〈鷹嶺ルイ〉＆コラボ在なら手札4枚まで引く
 * 推しスキル「ホイサホイサ」[-2][T1]: 手札2枚アーカイブ→2枚アーカイブしたら相手Debut以外のセンター/コラボに特殊50 (Q642)
 */
export default {
  number: 'hBP08-005',
  oshiStageSkill: {
    name: 'もう金曜だねルイ姉',
    *onTurnEnd(ctx) {
      const p = ctx.player;
      if (!p.center || !ctx.nameIs(p.center.stack[0], '鷹嶺ルイ') || !p.collab) return;
      ctx.drawUntil(4);
    },
  },
  oshiSkill: {
    name: 'ホイサホイサ',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      const opp = engine.state.players[1 - idx];
      if (p.hand.length < 2) return true;
      return ![opp.center, opp.collab].some((h) => h && !engine._hasBloomLevel(h, 'Debut'));
    },
    ai: { value: 70 },
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand', min: Math.min(2, ctx.player.hand.length), max: 2, ability: false,
        title: 'アーカイブする手札を選択（2枚）',
      });
      if (paid.count < 2) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'], not: { level: 'Debut' } },
        select: 'all', amount: 50,
      });
    },
  },
};
