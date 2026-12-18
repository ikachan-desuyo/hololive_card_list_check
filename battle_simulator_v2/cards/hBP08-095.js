/**
 * 破滅の呪文 (hBP08-095) サポート・イベント・LIMITED
 * 条件: 自ステージ全員#EN＆ライフ3以下
 * 効果: お互いのセンター/コラボに特殊50（ダウン時ライフ減らない）
 */
export default {
  number: 'hBP08-095',
  ai: { supportValue: () => 24 },
  support: {
    canUse(ctx) {
      const stage = ctx.holomems('self');
      return stage.length > 0 && stage.every((e) => ctx.hasTag(e.top, 'EN')) && ctx.player.life.length <= 3;
    },
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        side: 'opp', target: { zone: ['center', 'collab'] }, select: 'all', amount: 50, noLifeOnDown: true,
      });
      yield* ctx.dealSpecialDamageTo({
        side: 'self', target: { zone: ['center', 'collab'] }, select: 'all', amount: 50, noLifeOnDown: true,
      });
    },
  },
};
