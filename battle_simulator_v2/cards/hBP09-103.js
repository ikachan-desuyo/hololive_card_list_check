/**
 * 変な動き (hBP09-103) サポート・イベント・LIMITED
 * このカードは、自分の推しホロメンが〈白銀ノエル〉でなければ使えない。
 * 自分のアーカイブの[〈白銀ノエル〉と〈牛丼〉]1枚ずつを手札に戻す。
 */
export default {
  number: 'hBP09-103',

  support: {
    canUse(ctx) {
      return ctx.nameIs(ctx.player.oshi, '白銀ノエル')
        && ctx.hasCards('archive', { name: ['白銀ノエル', '牛丼'] });
    },
    *run(ctx) {
      yield* ctx.recoverArchiveToHandEach({
        specs: [
          { match: { name: '白銀ノエル' }, title: 'アーカイブから手札に戻す〈白銀ノエル〉を選択' },
          { match: { name: '牛丼' }, title: 'アーカイブから手札に戻す〈牛丼〉を選択' },
        ],
      });
    },
  },

  ai: {
    roleTags: ['recycle'],
    synergyWith: { names: ['白銀ノエル', '牛丼'], tags: ['3期生'] },
    playValue: ({ player }) => {
      const hasN = player.archive.some((c) => [c.name, ...(c.nameAliases || [])].includes('白銀ノエル'));
      const hasG = player.archive.some((c) => [c.name, ...(c.nameAliases || [])].includes('牛丼'));
      return hasN && hasG ? 5 : 2;
    },
  },
};
