/**
 * 轟はじめ (hBP09-019) ホロメン・白・1st (HP: 170)
 * ブルームエフェクト「はじめの愛チャ」:
 *   [バックポジション限定]自分のステージのホロメン1人を選ぶ。
 *   このターンの間、選んだホロメンのバトンタッチに必要な無色-2。
 * アーツ「ぶんぶんばんちょー」(白 40+):
 *   [センターポジション限定]このターンに自分のホロメンがバトンタッチしていたなら、このアーツ+20。
 */
export default {
  number: 'hBP09-019',

  bloomEffect: {
    name: 'はじめの愛チャ',
    zone: ['back'],
    *run(ctx) {
      if (!ctx.inSourceZone('back')) return;
      yield* ctx.addTurnBuff({
        target: null,
        select: 'choose',
        count: 1,
        kind: 'batonCostReduce',
        amount: 2,
        extra: { color: '無色' },
        description: 'このターン、選んだホロメンのバトンタッチ必要無色-2',
        title: 'バトンタッチ必要無色-2するホロメンを選択',
      });
    },
  },

  arts: {
    'ぶんぶんばんちょー': {
      dmgBonus(ctx) {
        return ctx.inSourceZone('center') && ctx.player.usedBatonTouchThisTurn ? 20 : 0;
      },
    },
  },

  ai: {
    roleTags: ['ramp'],
    bloomValue: ({ engine, holomem }) => (engine?._zoneOf(holomem) === 'back' ? 2 : 0),
    synergyWith: { names: ['轟はじめ'], tags: ['ReGLOSS'] },
  },
};
