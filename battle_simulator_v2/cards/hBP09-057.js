/**
 * 常闇トワ (hBP09-057) ホロメン・青・2nd (HP: 200)
 * アーツ「魔界学校の優等生」(青無 70):
 *   このアーツがこのターンに使う2回目のアーツなら、自分のデッキの上から4枚を見る。
 *   その中から、サポート1枚を公開し、手札に加える。そして残ったカードを好きな順でデッキの下に戻す。
 * アーツ「一人前の悪魔になるために」(青無無 100):
 *   このアーツがこのターンに使う3回目のアーツなら、相手のホロメン1人に特殊ダメージ50を与える。
 */
function towaExtraTargets(h, engine, opp) {
  const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(h));
  if (ownerIdx < 0) return [];
  const p = engine.state.players[ownerIdx];
  if (p.artsUsedCountThisTurn !== 2) return [];
  if (!engine.state.modifiers.some((m) => m.kind === 'hbp09_101_nonDebutBack3rd' && m.ownerIdx === ownerIdx)) return [];
  const out = [];
  opp.back.forEach((b, index) => {
    if (b && !engine._hasBloomLevel(b, 'Debut')) out.push({ zone: 'back', index });
  });
  return out;
}

export default {
  number: 'hBP09-057',
  artTargetExtraTargets: towaExtraTargets,

  arts: {
    '魔界学校の優等生': {
      *run(ctx) {
        if (ctx.player.artsUsedCountThisTurn !== 2) return;
        yield* ctx.lookTopDeckAndPick({
          count: 4,
          match: { kind: 'support' },
          max: 1,
          dest: 'hand',
          rest: 'bottom',
          orderRest: true,
          revealPicked: true,
          upTo: true,
          title: '手札に加えるサポートを選択',
        });
      },
    },
    '一人前の悪魔になるために': {
      *run(ctx) {
        if (ctx.player.artsUsedCountThisTurn !== 3) return;
        yield* ctx.dealSpecialDamageTo({
          side: 'opp',
          amount: 50,
        });
      },
    },
  },

  ai: {
    roleTags: ['search', 'removal', 'finisher'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
  },
};
