/** 白銀ノエル 2nd（hBP10-027） */
export default {
  number: 'hBP10-027',
  bloomEffect: {
    name: '団長と過ごす甘いひととき',
    *run(ctx) {
      let paid = 0;
      if (ctx.player.holoPower.length > 0 && (yield ctx.confirm('ホロパワーを1枚アーカイブしますか？（最大2枚）', 'アーカイブする', 'やめる'))) {
        paid += (yield* ctx.archiveHoloPowerTop(1)).length;
        if (paid === 1 && ctx.player.holoPower.length > 0 && (yield ctx.confirm('もう1枚ホロパワーをアーカイブしますか？（2/2）', 'アーカイブする', 'やめる'))) {
          paid += (yield* ctx.archiveHoloPowerTop(1)).length;
        }
      }
      if (paid > 0) {
        yield* ctx.searchDeckToHand({
          match: { name: '牛丼' },
          count: paid,
          upTo: true,
        });
      }
    },
  },
  arts: {
    'みんなにはナイショだよ': {
      dmgBonus: (ctx) => (ctx.usedSupportNamed('牛丼') ? 60 : 0),
    },
  },
  ai: { roleTags: ['search', 'finisher'], synergyWith: { names: ['白銀ノエル', '牛丼'] } },
};
