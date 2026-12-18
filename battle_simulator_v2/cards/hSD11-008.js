/** 水宮枢 (hSD11-008) 青・1st・HP160 */
function debuffOppCenter(ctx, amount) {
  const center = ctx.opponent.center;
  if (!center) return;
  ctx.addTurnModifier({
    kind: 'batonCostReduce', color: '無色', amount,
    ownerIdx: 1 - ctx.playerIdx, targetUids: center.uid != null ? [center.uid] : undefined,
    match: (h) => h === center, untilTurn: ctx.state.turn + 1,
    description: `${center.stack[0].name} のバトンタッチ必要無色+${-amount}（次の相手ターン終了まで）`,
  });
}

export default {
  number: 'hSD11-008',
  collabEffect: { name: 'FLOW GLOWのえらい宣伝担当', *run(ctx) { debuffOppCenter(ctx, -1); } },
  arts: {
    '愛は時間ですよ': {
      *run(ctx) {
        if (!ctx.artTarget || ctx.batonCostCount(ctx.artTarget, '無色') < 2) return;
        if (ctx.player.cheerDeck.length === 0) return;
        const dest = yield ctx.chooseHolomem({ side: 'self', filter: { zone: 'back' }, title: 'エールを送るバックホロメンを選択' });
        if (dest) ctx.sendCheerFromCheerDeckTop(dest.holomem);
      },
    },
  },
};
