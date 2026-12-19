/**
 * 響咲リオナ (hBP08-020) 白・2nd・HP180
 * コラボエフェクト「セクシーダンスクィーン」: デッキ上1〜2枚アーカイブ可→枚数分ドロー
 * アーツ「挑戦のまなざし」(110+): 今ターンにデッキから3枚以上アーカイブ済みなら+40
 */
export default {
  number: 'hBP08-020',
  ai: { collabValue: ({ player }) => (player.deck.length >= 2 ? 55 : player.deck.length === 1 ? 30 : 0) },
  collabEffect: {
    name: 'セクシーダンスクィーン',
    *run(ctx) {
      let archived = 0;
      for (let i = 0; i < 2 && ctx.player.deck.length > 0; i++) {
        const ok = yield ctx.confirm(
          `デッキの上から1枚をアーカイブする？（${i + 1}/2・アーカイブ1枚につき1枚ドロー）`,
          'アーカイブする', 'やめる');
        if (!ok) break;
        const { revealed } = yield* ctx.revealTopDeckAndProcess({
          count: 1, useRevealBonus: false, match: () => true, dest: 'archive',
        });
        if (revealed.length > 0) archived++;
      }
      if (archived > 0) ctx.draw(archived);
    },
  },
  arts: {
    '挑戦のまなざし': {
      dmgBonus: (ctx) => (ctx.deckArchivedCountThisTurn() >= 3 ? 40 : 0),
    },
  },
};
