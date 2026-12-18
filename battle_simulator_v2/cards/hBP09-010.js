/**
 * 大空スバル (hBP09-010) ホロメン・白・1st (HP: 170)
 * コラボエフェクト「高まるテンション」:
 *   自分のデッキを2枚引き、手札2枚を好きな順でデッキの下に戻す。
 * アーツ「ここから盛り上がるっスよ！」(白無 30):
 *   相手のステージのツール1枚をアーカイブする。
 */
export default {
  number: 'hBP09-010',

  collabEffect: {
    name: '高まるテンション',
    *run(ctx) {
      ctx.draw(2);
      yield* ctx.returnCardsToDeck({
        from: 'hand',
        count: 2,
        dest: 'bottom',
        order: true,
        title: 'デッキの下に戻す手札を選択',
      });
    },
  },

  arts: {
    'ここから盛り上がるっスよ！': {
      *run(ctx) {
        yield* ctx.archiveOppAttachment({
          match: { supportType: 'ツール' },
          title: 'アーカイブする相手のツールを選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['draw', 'disrupt'],
    synergyWith: { names: ['大空スバル'], tags: ['2期生'] },
  },
};
