/**
 * 博衣こより (hEB01-021) 1st・黄・#サマー
 * コラボエフェクト「助手くんの夏は、こよが独り占め♡」:
 *   自分のステージの〈こよりの助手くん〉1枚につき、自分のホロメン1人のHP20回復。
 */
export default {
  number: 'hEB01-021',
  collabEffect: {
    name: '助手くんの夏は、こよが独り占め♡',
    *run(ctx) {
      const assistantCount = ctx.holomems('self').reduce(
        (sum, e) => sum + (e.holomem.attachments || []).filter((a) => ctx.nameIs(a, 'こよりの助手くん')).length,
        0,
      );
      if (assistantCount <= 0) return;
      // Q761 準拠: 「X枚につき、自分のホロメン1人のHP20回復」は合計回復量を1対象へ
      yield* ctx.healTargets({
        amount: assistantCount * 20,
        select: 'choose',
        count: 1,
      });
    },
  },
  ai: {
    roleTags: ['comboPiece'],
    synergyWith: { names: ['博衣こより', 'こよりの助手くん'] },
    collabValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => (h.attachments || []).some((a) => engine._nameIs(a, 'こよりの助手くん'))) && engine._stageHolomems(player).some((h) => (h.damage || 0) > 0) ? 20 : 0),
  },
};
