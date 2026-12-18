/** プテラノドン（ツール / hBP10-101） */
function isAki(holomem, eng) {
  return !!holomem && eng._nameIs(holomem.stack[0], 'アキ・ローゼンタール');
}

export default {
  number: 'hBP10-101',
  attached: {
    *onHostCollab(ctx) {
      if (!isAki(ctx.sourceHolomem, ctx.engine)) return;
      yield* ctx.lookTopDeckAndPick({
        count: 4,
        pick: 1,
        upTo: true,
        match: { kind: 'holomen', name: 'アキ・ローゼンタール' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
      });
    },
    onHostDown(ctx, info) {
      if (!isAki(info.holomem, ctx.engine)) return;
      const idx = info.holomem.attachments.findIndex((a) => ctx.nameIs(a, 'プテラノドン'));
      if (idx >= 0) {
        const [card] = info.holomem.attachments.splice(idx, 1);
        ctx.player.deck.push(card);
        ctx.log(`${ctx.player.name}: ${card.name} をデッキの下に戻した`);
      }
    },
  },
  ai: { roleTags: ['search', 'recycle'], playValue: 70, synergyWith: { names: ['アキ・ローゼンタール'], tags: ['恐竜'] } },
};
