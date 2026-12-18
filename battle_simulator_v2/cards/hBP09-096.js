/**
 * コンコ コンコンコ コンコンコン (hBP09-096) サポート・イベント
 * 自分のステージの#ReGLOSSを持つホロメン1人を選ぶ。このターンの間、
 * 選んだホロメンのバトンタッチに必要な無色-1。
 * その後、自分のアーカイブのエール1枚を自分のバックの〈轟はじめ〉に送る。
 */
export default {
  number: 'hBP09-096',

  support: {
    canUse(ctx) {
      return ctx.findHolomems('self', { tag: 'ReGLOSS' }).length > 0;
    },
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { tag: 'ReGLOSS' },
        select: 'choose',
        count: 1,
        kind: 'batonCostReduce',
        amount: 1,
        extra: { color: '無色' },
        description: 'このターン、選んだ#ReGLOSSのバトンタッチ必要無色-1',
        title: 'バトンタッチ必要無色-1する#ReGLOSSを選択',
      });
      yield* ctx.sendCheerFromArchive({
        target: { zone: 'back', name: '轟はじめ' },
        count: 1,
        optional: false,
      });
    },
  },

  ai: {
    roleTags: ['ramp', 'recycle'],
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
    playValue: ({ player }) => (player.archive.some((c) => c.kind === 'cheer') ? 4 : 2),
  },
};
