/**
 * 大神ミオ (hBP09-032) ホロメン・緑・Debut (HP: 100)
 * コラボエフェクト「黒髪のケモミミ少女」:
 *   自分の手札の[マスコットかファン]1枚を公開し、デッキの上に戻せる：
 *   自分のエールデッキの上から1枚を自分の#ゲーマーズを持つホロメンに送る。
 */
export default {
  number: 'hBP09-032',

  collabEffect: {
    name: '黒髪のケモミミ少女',
    *run(ctx) {
      if (!ctx.hasCards('hand', { supportType: ['マスコット', 'ファン'] })) return;
      const returned = yield* ctx.returnCardsToDeck({
        from: 'hand',
        match: { supportType: ['マスコット', 'ファン'] },
        count: 1,
        dest: 'top',
        reveal: true,
        optional: true,
        title: 'デッキの上に戻すマスコット/ファンを選択（任意）',
      });
      if (returned.length === 0) return;
      if (ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { tag: 'ゲーマーズ' },
        title: 'エールを送る#ゲーマーズを持つホロメンを選択',
      });
      if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['大神ミオ'], tags: ['ゲーマーズ'] },
    confirmValue: ({ player }) => (player.cheerDeck.length > 0 ? 2 : -1),
    collabValue: ({ player }) => (player.hand.some((c) => c.supportType === 'マスコット' || c.supportType === 'ファン') ? 18 : 0),
  },
};
