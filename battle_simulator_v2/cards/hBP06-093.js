/** 山田ルイ54世 (hBP06-093) サポート・イベント・LIMITED */
export default {
  number: 'hBP06-093',
  ai: { roleTags: ['search', 'ramp'], synergyWith: { tags: ['秘密結社holoX'] } },
  support: {
    canUse(ctx) {
      const all = ctx.holomems('self');
      if (!(all.length > 0 && all.every((e) => ctx.hasTag(e.top, '秘密結社holoX')))) return false;
      const own = all.reduce((s, e) => s + e.holomem.cheers.length, 0);
      const opp = ctx.holomems('opp').reduce((s, e) => s + e.holomem.cheers.length, 0);
      return ctx.player.deck.length > 0 || (own < opp && ctx.player.cheerDeck.length > 0);
    },
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', tag: '秘密結社holoX' },
        count: 2,
        title: '手札に加える #秘密結社holoX のホロメンを選択',
      });
      const own = ctx.holomems('self').reduce((s, e) => s + e.holomem.cheers.length, 0);
      const opp = ctx.holomems('opp').reduce((s, e) => s + e.holomem.cheers.length, 0);
      if (own < opp && ctx.player.cheerDeck.length > 0) {
        const target = yield ctx.chooseHolomem({ side: 'self', title: 'エールデッキの上から1枚を送るホロメンを選択', optional: true });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      }
    },
  },
};
