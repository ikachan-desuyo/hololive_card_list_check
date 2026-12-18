/** 儒烏風亭らでん 1st（hBP10-049） */
export default {
  number: 'hBP10-049',
  // ギフト: 伝統の申し子 (アーカイブに#文化サポート3枚以上ならHP+30)
  auraHpPlus(src, target, eng) {
    if (src !== target) return 0;
    const ownerIdx = eng.state.players.findIndex((p) => eng._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return 0;
    const cnt = eng.state.players[ownerIdx].archive
      .filter((c) => c.kind === 'support' && (c.tags || []).includes('文化')).length;
    return cnt >= 3 ? 30 : 0;
  },
  arts: {
    '革新の体現者': {
      *run(ctx) {
        if (ctx.countCards('archive', { kind: 'support', tag: '文化' }) >= 3) {
          yield* ctx.dealSpecialDamageTo({ target: null, amount: 30 });
        }
      },
    },
  },
  ai: { roleTags: ['wall', 'removal'], synergyWith: { names: ['儒烏風亭らでん'], tags: ['文化'] } },
};
