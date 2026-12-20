/** シオリ・ノヴェラ (hBP04-053) 青・1st・Buzz */
export default {
  number: 'hBP04-053',
  ai: { roleTags: ['ramp', 'removal'], synergyWith: { tags: ['EN'] }, bloomValue: ({ engine, player }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('EN')) ? 40 : 0), },
  bloomEffect: {
    name: '禁断の知識',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { tag: 'EN' },
        title: 'エールデッキの上から1枚を送る #EN ホロメンを選択',
      });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
  arts: {
    '思い出の栞': {
      *run(ctx) {
        if (ctx.player.holoPower.length === 0) return;
        if (!(yield ctx.confirm('ホロパワーの上から1枚を公開しますか？', '公開する', '公開しない'))) return;
        const [top] = yield* ctx.revealTopHoloPower(1, { rest: 'bottom' });
        if (top && top.kind === 'holomen' && ctx.hasTag(top, 'EN')) {
          yield* ctx.dealSpecialDamageTo({ side: 'opp', amount: 20 });
        }
      },
    },
  },
};
