/**
 * 兎田ぺこら 1st (hBP01-041) 緑・1st・HP90（#JP #3期生 #ケモミミ）
 * ブルームエフェクト「成長した兎田ぺこらを」:
 *   自分のエールデッキの上から1枚を、自分のセンターホロメンかコラボホロメンに送る。
 * アーツ「見逃しちゃだめぺこだよ！」(30): 追加効果なし（素点のみ）。
 */
export default {
  number: 'hBP01-041',
  ai: { bloomValue: ({ player }) => (player.cheerDeck.length > 0 && (player.center || player.collab) ? 42 : 0) },
  bloomEffect: {
    name: '成長した兎田ぺこらを',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      if (ctx.holomems('self', (e) => e.pos.zone === 'center' || e.pos.zone === 'collab').length === 0) return;
      // Q65/Q76 準拠: エールの色を確認してから送るホロメンを選ぶ
      const [cheer] = ctx.lookTopCheerDeck(1);
      if (!cheer) return;
      ctx.flashReveal(cheer);
      ctx.log(`${ctx.player.name}: エールデッキから ${cheer.name} を公開`);
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.pos.zone === 'center' || e.pos.zone === 'collab',
        title: `公開した ${cheer.name} を送るセンターorコラボホロメンを選択`,
      });
      if (target) ctx.sendRevealedCheer(cheer, target.holomem);
      else ctx.cheerDeckToBottom([cheer]);
    },
  },
};
