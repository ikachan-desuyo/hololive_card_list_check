/** 儒烏風亭らでん 2nd（hBP10-052） */
export default {
  number: 'hBP10-052',
  // ギフト: 風情に誘われて (自ターンでホロパワーからアーカイブに置かれた時、自身を手札に加える)
  triggers: {
    onArchivedFromHoloPower(ctx, card) {
      if (ctx.playerIdx !== ctx.state.turnPlayer) return;
      if (card && ctx.player.archive.includes(card)) {
        ctx.removeFromArchive(card);
        ctx.addToHand(card, { reveal: true });
      }
    },
  },
  arts: {
    'マジ雅じゃんそれ～！': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '儒烏風亭らでん')) return;
        const condMet = ctx.countCards('archive', { kind: 'support', tag: '文化' }) >= 5;
        const paid = yield* ctx.payCost({
          type: 'holoPower',
          count: 3,
          optional: true,
          condMet,
          costReward: { specialDmgEach: 100, specialDmgTargets: 2, excludeLevel: 'Debut' },
          title: 'ホロパワー3枚をアーカイブしますか？',
        });
        if (!paid.paid) return;
        if (!condMet) return;
        yield* ctx.dealSpecialDamageTo({
          target: { excludeLevel: 'Debut' },
          count: 2,
          amount: 100,
        });
      },
    },
  },
  ai: { roleTags: ['recycle', 'removal', 'finisher'], synergyWith: { names: ['儒烏風亭らでん'], tags: ['文化'] } },
};
