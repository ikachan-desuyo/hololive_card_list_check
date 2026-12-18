/**
 * ハコス・ベールズ (hBP09-049) ホロメン・赤・2nd (HP: 190)
 * ギフト「熱き取り調べ」:
 *   自分の推しホロメンが〈大空スバル〉なら、このホロメンのアーツに必要な無色-3。
 * アーツ「しらばっくれるな！」(無無無 80):
 *   自分の推しホロメンが〈大空スバル〉なら、自分のアーカイブの
 *   [〈大空スバル〉か〈ハコス・ベールズ〉]1枚を手札に戻す。
 */
export default {
  number: 'hBP09-049',

  artsCostDeltaAura(src, target, engine) {
    if (src !== target) return [];
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return [];
    return engine._nameIs(engine.state.players[ownerIdx].oshi, '大空スバル')
      ? [{ color: '無色', delta: -3 }]
      : [];
  },

  arts: {
    'しらばっくれるな！': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '大空スバル')) return;
        yield* ctx.recoverArchiveToHand({
          match: { name: ['大空スバル', 'ハコス・ベールズ'] },
          count: 1,
          optional: false,
          title: 'アーカイブから手札に戻す〈大空スバル〉か〈ハコス・ベールズ〉を選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'recycle'],
    synergyWith: { names: ['大空スバル', 'ハコス・ベールズ'], tags: ['Promise'] },
  },
};
