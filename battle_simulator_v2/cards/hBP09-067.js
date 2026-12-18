/**
 * 綺々羅々ヴィヴィ (hBP09-067) ホロメン・紫・1st (HP: 130)
 * ブルームエフェクト「あまあまヴィヴィ」[ターンに1回]:
 *   自分の推しホロメンが〈綺々羅々ヴィヴィ〉なら、自分のデッキを2枚引き、
 *   相手は、自身のデッキを1枚引く。
 */
export default {
  number: 'hBP09-067',

  bloomEffect: {
    name: 'あまあまヴィヴィ',
    oncePerTurn: true,
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '綺々羅々ヴィヴィ')) return;
      yield* ctx.withOncePerTurn('hBP09-067:あまあまヴィヴィ', () => {
        ctx.draw(2);
        ctx.draw(1, { side: 'opp' });
      });
    },
  },

  ai: {
    roleTags: ['draw'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
  },
};
