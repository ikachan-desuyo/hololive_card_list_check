/**
 * 虎金妃笑虎 (hBP07-089) 黄・1st
 * ブルームエフェクト「っしゃ反撃抜刀」[T1]: 直前の相手ターンに#FLOW#GLOWがダウンしていたら2ドロー
 */
export default {
  number: 'hBP07-089',
  ai: { bloomValue: ({ player }) => (player.deck.length > 0 && (player.downedCardsLastOppTurn || []).some((c) => (c.tags || []).includes('FLOW') && (c.tags || []).includes('GLOW')) ? 55 : 0) },
  bloomEffect: {
    name: 'っしゃ反撃抜刀',
    *run(ctx) {
      const downed = ctx.player.downedCardsLastOppTurn || [];
      if (!downed.some((c) => ctx.hasTag(c, 'FLOW') && ctx.hasTag(c, 'GLOW'))) return;
      yield* ctx.withOncePerTurn('hBP07-089:反撃抜刀', (c) => { c.draw(2); });
    },
  },
};
