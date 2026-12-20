/** 雪花ラミィ (hBP04-044) 青・Debut */
export default {
  number: 'hBP04-044',
  ai: { roleTags: ['search'], synergyWith: { names: ['雪民', '雪花ラミィ'] }, collabValue: ({ engine, player }) => (player.deck.length === 0 || engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '雪花ラミィ') && (h.attachments || []).some((a) => engine._nameIs(a, '雪民'))) ? 0 : 45), },
  collabEffect: {
    name: 'Snow flower',
    *run(ctx) {
      if (ctx.findHolomems('self', { name: '雪花ラミィ', hasAttachment: { name: '雪民' } }).length > 0) return;
      yield* ctx.searchDeckToAttach({
        match: { name: '雪民' },
        target: { name: '雪花ラミィ' },
        count: 1,
        triggerAttach: false,
        title: 'デッキから付ける〈雪民〉を選択',
      });
    },
  },
};
