/**
 * 大神ミオ (hBP09-033) ホロメン・緑・1st (HP: 170)
 * ブルームエフェクト「濡れ髪ミオしゃ」:
 *   自分のデッキの上から1枚をアーカイブできる：
 *   アーカイブしたカードがサポートなら、自分のエールデッキの上から1枚を自分のホロメンに送る。
 */
export default {
  number: 'hBP09-033',

  bloomEffect: {
    name: '濡れ髪ミオしゃ',
    *run(ctx) {
      if (ctx.player.deck.length === 0) return;
      const ok = yield ctx.confirm('デッキの上から1枚をアーカイブしますか？（サポートならエール+1）', 'アーカイブする', 'しない');
      if (!ok) return;
      const card = ctx.player.deck.shift();
      ctx.player.archive.push(card);
      ctx.recordDeckArchive(1);
      if (card.kind === 'support') ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, card);
      ctx.flashReveal(card);
      ctx.log(`${ctx.player.name}: デッキの上から ${card.name} をアーカイブ`);
      if (card.kind === 'support' && ctx.player.cheerDeck.length > 0) {
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          title: 'エールを送る自分のホロメンを選択',
        });
        if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
      }
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['大神ミオ'], tags: ['ゲーマーズ'] },
    confirmValue: ({ player }) => (player.deck.length > 5 && player.cheerDeck.length > 0 ? 1 : -1),
    bloomValue: ({ player }) => (player.deck.length > 0 ? 22 : 0),
  },
};
