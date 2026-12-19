/**
 * 輪堂千速 (hBP09-037) ホロメン・緑・2nd (HP: 200)
 * ギフト「Fantastic Driver」:
 *   このホロメンが相手のホロメンをダウンさせた時、自分の#FLOW GLOWを持つバックホロメン1人を選ぶ。
 *   選んだホロメンを含め重なっているホロメンすべてを手札に戻せる。
 * アーツ「Victory Feast」(緑緑無 80+):
 *   自分の推しホロメンが〈輪堂千速〉なら、自分のステージのDebut以外のホロメン1人につき、
 *   このアーツ+30。
 */
export default {
  number: 'hBP09-037',

  triggers: {
    *onOpponentDown(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: { zone: 'back', allTags: ['FLOW', 'GLOW'] },
        optional: true,
        title: '手札に戻す#FLOW GLOWを持つバックホロメンを選択（任意）',
        intent: 'returnToDeck',
      });
      if (!target) return;
      yield* ctx.bounceToHand(target.holomem, { includeStack: true });
    },
  },

  arts: {
    'Victory Feast': {
      dmgBonus(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '輪堂千速')) return 0;
        return ctx.findHolomems('self', { excludeLevel: 'Debut' }).length * 30;
      },
    },
  },

  ai: {
    roleTags: ['recycle', 'finisher'],
    synergyWith: { names: ['輪堂千速'], tags: ['FLOW', 'GLOW'] },
  },
};
