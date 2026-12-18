/**
 * ホロライブ体力王決定戦 (hBP09-104) サポート・イベント・LIMITED
 * このターンの間、自分のステージの残りHPが最も高いホロメン全員のアーツ+30。
 */
export default {
  number: 'hBP09-104',

  support: {
    canUse(ctx) {
      return ctx.holomems('self').length > 0;
    },
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { maxBy: 'remainHp' },
        select: 'all',
        kind: 'artsPlus',
        amount: 30,
        description: 'ホロライブ体力王決定戦（残りHP最大全員アーツ+30）',
      });
    },
  },

  ai: {
    roleTags: ['finisher'],
    playValue: ({ player }) => (player.center ? 3 : 0),
  },
};
