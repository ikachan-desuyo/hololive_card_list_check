/**
 * 輪堂千速 (hBP07-035) 緑・2nd・HP190
 * コラボエフェクト「Give Me Hype!!」: 今ターンBloomした自#FLOW#GLOW数分エールデッキ上から自身へ送る
 * アーツ「サージングエキゾースト」(160): 全エールを好きな順でエールデッキ下→戻した枚数まで引く
 */
export default {
  number: 'hBP07-035',
  ai: { collabValue: ({ engine, player }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => h.bloomedTurn === engine.state.turn && (h.stack[0].tags || []).includes('FLOW') && (h.stack[0].tags || []).includes('GLOW')) ? 60 : 0), cheerGain: 2 },
  collabEffect: {
    name: 'Give Me Hype!!',
    *run(ctx) {
      const count = ctx.findHolomems('self', { bloomedThisTurn: true, allTags: ['FLOW', 'GLOW'] }).length;
      if (count > 0) ctx.sendCheersFromCheerDeckTop(ctx.sourceHolomem, { count });
    },
  },
  arts: {
    'サージングエキゾースト': {
      *run(ctx) {
        const holomem = ctx.sourceHolomem;
        if (!holomem) return;
        const cheers = [...holomem.cheers];
        if (cheers.length > 0) {
          const ordered = yield* ctx.orderCardsFlow(cheers, 'エールデッキの下に戻す順番');
          for (const cheer of ordered) {
            const idx = holomem.cheers.indexOf(cheer);
            if (idx !== -1) holomem.cheers.splice(idx, 1);
          }
          ctx.player.cheerDeck.push(...ordered);
          ctx.log(`${holomem.stack[0].name} のエール${cheers.length}枚を好きな順でエールデッキの下に戻した`);
        }
        ctx.drawUntil(cheers.length);
      },
    },
  },
};
