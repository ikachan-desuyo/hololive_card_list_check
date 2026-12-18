/** 秘密結社holoX (hBP02-080) サポート・イベント・LIMITED */
export default {
  number: 'hBP02-080',
  ai: {
    roleTags: ['search', 'draw'],
    synergyWith: { tags: ['秘密結社holoX'] },
    supportValue({ engine, player }) {
      const hasHoloX = engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('秘密結社holoX'));
      return hasHoloX ? 26 : 14;
    },
  },
  support: {
    canUse(ctx) { return ctx.player.hand.filter((c) => c !== ctx.sourceCard).length <= 6 && ctx.player.deck.length > 0; },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        max: 4,
        upTo: true,
        match: { kind: 'holomen', tag: '秘密結社holoX' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #秘密結社holoX ホロメンを選択（任意・好きな枚数）',
      });
    },
  },
};
