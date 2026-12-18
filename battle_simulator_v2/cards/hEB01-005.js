/**
 * ときのそら (hEB01-005) Debut・赤・#サマー
 * コラボエフェクト「うんうん、今度海に行かないって？」:
 *   自分が後攻で最初のターンなら、自分のデッキから、エクストラを持つDebut〈ときのそら〉1～3枚を
 *   ステージに出す。そしてデッキをシャッフルする。3枚出したなら、自分の手札1枚をデッキの下に戻す。
 */
export default {
  number: 'hEB01-005',
  collabEffect: {
    name: 'うんうん、今度海に行かないって？',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      const placed = yield* ctx.searchDeckToStage({
        match: { kind: 'holomen', hasExtra: true, level: 'Debut', name: 'ときのそら' },
        min: 1,
        max: 3,
        reveal: true,
        shuffle: true,
      });
      if (placed.length >= 3 && ctx.player.hand.length > 0) {
        yield* ctx.returnCardsToDeck({
          from: 'hand',
          count: 1,
          dest: 'bottom',
          order: false,
          optional: false,
          title: 'デッキの下に戻す手札を1枚選択',
        });
      }
    },
  },
  ai: {
    roleTags: ['search', 'comboPiece'],
    synergyWith: { names: ['ときのそら'] },
  },
};
