/**
 * 雪花ラミィ (hBP09-081) ホロメン・黄・1st (HP: 170)
 * ギフト「BIG3懇親会 side L」:
 *   自分のアーカイブの#ラミィのお酒を持つサポートが1枚以下なら、
 *   このホロメンのアーツに必要な無色+1。
 * アーツ「んー！ うますぎるー！」(黄黄 60):
 *   このホロメンのエール2枚をアーカイブできる：相手のDebut以外のホロメン1人に特殊ダメージ40を与える。
 */
export default {
  number: 'hBP09-081',

  artsCostDeltaAura(src, target, engine) {
    if (src !== target) return [];
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return [];
    const sakeCount = (engine.state.players[ownerIdx].archive || []).filter(
      (c) => c.kind === 'support' && (c.tags || []).includes('ラミィのお酒'),
    ).length;
    return sakeCount <= 1 ? [{ color: '無色', delta: 1 }] : [];
  },

  arts: {
    'んー！ うますぎるー！': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        if (!self) return;
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          count: 2,
          optional: true,
          title: 'エール2枚をアーカイブして相手のDebut以外に特殊ダメージ40を与えますか？',
        });
        if (paid.count >= 2) {
          yield* ctx.dealSpecialDamageTo({
            side: 'opp',
            target: { excludeLevel: 'Debut' },
            amount: 40,
            title: '特殊ダメージ40を与える相手のDebut以外のホロメンを選択',
          });
        }
      },
    },
  },

  ai: {
    roleTags: ['removal'],
    synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒', '5期生'] },
    confirmValue: ({ engine, idx }) => {
      const opp = engine?.state?.players?.[1 - idx];
      return opp?.back?.some((b) => b && b.damage > 0) ? 2 : 0;
    },
  },
};
