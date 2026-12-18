/**
 * 博衣こより (hEB01-024) 2nd・黄・#サマー
 * ギフト「こよに溺れちゃえ～っ！」:
 *   このホロメンに付いている〈こよりの助手くん〉1枚につき、
 *   このホロメンのHP+10し、このホロメンのアーツに必要な無色-1。
 * アーツ「皆にはナイショの、特別な時間…♡」120+:
 *   自分のデッキの上から、自分のステージのエールと同じ枚数を公開する。
 *   公開したホロメン1枚につき、このアーツ+20し、自分のホロメン1人のHP20回復。
 *   そして公開したカードをデッキに戻してシャッフルする。
 */
function countAssistants(holomem, engine) {
  return (holomem.attachments || []).filter((a) => engine._nameIs(a, 'こよりの助手くん')).length;
}

export default {
  number: 'hEB01-024',
  auraHpPlus(src, target, engine) {
    return src === target ? countAssistants(src, engine) * 10 : 0;
  },
  artsCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const n = countAssistants(src, engine);
    return n > 0 ? [{ color: '無色', amount: n }] : [];
  },
  arts: {
    '皆にはナイショの、特別な時間…♡': {
      *run(ctx) {
        const totalCheers = ctx.holomems('self').reduce(
          (sum, e) => sum + (ctx.engine._cheerCountValue ? ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx) : e.holomem.cheers.length),
          0,
        );
        const { revealed } = yield* ctx.revealTopDeckAndProcess({
          count: totalCheers,
          useRevealBonus: true,
          match: () => false,
          rest: 'shuffle',
        });
        if (revealed.length === 0) ctx.shuffleDeck();
        const holoCount = revealed.filter((c) => c.kind === 'holomen').length;
        if (holoCount > 0) {
          ctx.addArtBonus(holoCount * 20, '皆にはナイショの、特別な時間…♡');
          // Q761: 公開したホロメン枚数×20を、自分のホロメン1人へまとめて回復する
          yield* ctx.healTargets({
            amount: holoCount * 20,
            select: 'choose',
            count: 1,
          });
        }
      },
    },
  },
  ai: {
    bloomValue: 22,
    roleTags: ['finisher', 'wall'],
    synergyWith: { names: ['博衣こより', 'こよりの助手くん'] },
  },
};
