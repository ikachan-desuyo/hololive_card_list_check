/** 儒烏風亭らでん 2nd（hBP10-051） */
export default {
  number: 'hBP10-051',
  collabEffect: {
    name: 'いい質問ですねぇ',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'support', tag: '文化' },
        count: 1,
      });
    },
  },
  arts: {
    'これを言うためにホロライブに入った！': {
      *run(ctx) {
        let paid = 0;
        if (ctx.player.holoPower.length > 0 && (yield ctx.confirm('ホロパワーを1枚アーカイブしますか？（最大2枚・+50/枚）', 'アーカイブする', 'やめる'))) {
          paid += (yield* ctx.archiveHoloPowerTop(1)).length;
          if (paid === 1 && ctx.player.holoPower.length > 0 && (yield ctx.confirm('もう1枚ホロパワーをアーカイブしますか？（2/2）', 'アーカイブする', 'やめる'))) {
            paid += (yield* ctx.archiveHoloPowerTop(1)).length;
          }
        }
        if (paid > 0) ctx.addArtBonus(50 * paid, 'これを言うためにホロライブに入った！');
      },
    },
  },
  ai: { roleTags: ['search', 'finisher'], synergyWith: { names: ['儒烏風亭らでん'], tags: ['文化'] } },
};
