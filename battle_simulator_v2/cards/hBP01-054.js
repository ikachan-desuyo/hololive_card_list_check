/** アイラニ・イオフィフティーン (hBP01-054) 緑・1st */
export default {
  number: 'hBP01-054',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['ID'] }, bloomValue: ({ engine, player }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('ID') && !engine._nameIs(h.stack[0], 'アイラニ・イオフィフティーン')) ? 40 : 0), },
  bloomEffect: {
    name: '緑の光が広がる海',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const filter = (e) => ctx.hasTag(e.top, 'ID') && !ctx.nameIs(e.top, 'アイラニ・イオフィフティーン');
      if (ctx.holomems('self', filter).length === 0) return;
      // Q65/Q76 準拠: エールの色を確認してから送るホロメンを選ぶ
      const [cheer] = ctx.lookTopCheerDeck(1);
      if (!cheer) return;
      ctx.flashReveal(cheer);
      ctx.log(`${ctx.player.name}: エールデッキから ${cheer.name} を公開`);
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter,
        title: `公開した ${cheer.name} を送るホロメンを選択`,
      });
      if (target) ctx.sendRevealedCheer(cheer, target.holomem);
      else ctx.cheerDeckToBottom([cheer]);
    },
  },
};
