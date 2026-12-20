/** 戌神ころね (hBP06-068) 紫・1st */
export default {
  number: 'hBP06-068',
  ai: { roleTags: ['search', 'draw'], synergyWith: { names: ['ゆび'] }, bloomValue: ({ engine, idx, player }) => (engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP06-068:まかしなー' && m.ownerIdx === idx) || player.deck.length === 0 ? 0 : 34), },
  bloomEffect: {
    name: 'まかしなー',
    *run(ctx) {
      const KEY = 'hBP06-068:まかしなー';
      if (ctx.oncePerTurnUsed(KEY)) return;
      ctx.markOncePerTurn(KEY);
      yield* ctx.searchDeckToHand({ match: { name: 'ゆび' }, count: 1, title: '手札に加える〈ゆび〉を選択' });
    },
  },
  arts: {
    'おめでとうをありがとう！': {
      *run(ctx) {
        if (ctx.findHolomems('self', { hasAttachment: { kind: 'support' } }).length === 0) return;
        ctx.draw(1);
        if (ctx.player.hand.length > 0) yield* ctx.payCost({ type: 'hand', count: 1, title: 'アーカイブする手札1枚を選択' });
      },
    },
  },
};
